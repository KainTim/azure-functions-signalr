#!/usr/bin/env bash
# deploy.sh — Deploy AzureFeed to Azure
# Usage: ./deploy.sh [resource-group] [location]
#
# Prerequisites: az cli logged in, func core tools v4 installed

set -euo pipefail

# ── Config (edit these or pass as args) ────────────────────────────
RESOURCE_GROUP="rg-twitter"
LOCATION="francecentral"
SIGNALR_NAME="azurefeed-signalr-$RANDOM"
STORAGE_NAME="azurefeedstor$RANDOM"
FUNCAPP_NAME="azurefeed-api-$RANDOM"
SKU_SIGNALR="Free_F1"   # Free tier: 20 connections, 20k messages/day
SKU_STORAGE="Standard_LRS"
NODE_VERSION="20"

echo ""
echo "╔══════════════════════════════════════════════════════════╗"
echo "║          AzureFeed — Azure Deployment Script             ║"
echo "╚══════════════════════════════════════════════════════════╝"
echo ""
echo "  Resource Group : $RESOURCE_GROUP"
echo "  Location       : $LOCATION"
echo "  SignalR        : $SIGNALR_NAME"
echo "  Function App   : $FUNCAPP_NAME"
echo ""

# ── 1. Login check ──────────────────────────────────────────────────
echo "▶ Checking Azure login..."
az account show --query "name" -o tsv || { echo "❌ Run 'az login' first"; exit 1; }

# ── 2. Resource Group ───────────────────────────────────────────────
echo ""
echo "▶ Creating resource group '$RESOURCE_GROUP' in '$LOCATION'..."
az group create --name "$RESOURCE_GROUP" --location "$LOCATION" -o none

# ── 3. Storage Account (required by Functions) ──────────────────────
echo "▶ Creating storage account '$STORAGE_NAME'..."
az storage account create \
  --name "$STORAGE_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --location "$LOCATION" \
  --sku "$SKU_STORAGE" \
  --kind StorageV2 \
  --min-tls-version TLS1_2 \
  -o none

STORAGE_CONN=$(az storage account show-connection-string \
  --name "$STORAGE_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --query connectionString -o tsv)

STORAGE_KEY=$(az storage account keys list \
  --account-name "$STORAGE_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --query "[0].value" -o tsv)

# ── 4. Azure SignalR Service ─────────────────────────────────────────
echo "▶ Creating SignalR Service '$SIGNALR_NAME' (Serverless mode)..."
az signalr create \
  --name "$SIGNALR_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --location "$LOCATION" \
  --sku "$SKU_SIGNALR" \
  --service-mode Serverless \
  -o none

echo "▶ Configuring SignalR CORS..."
az signalr cors update \
  --name "$SIGNALR_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --allowed-origins "*" \
  -o none

SIGNALR_CONN=$(az signalr key list \
  --name "$SIGNALR_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --query primaryConnectionString -o tsv)

# ── 5. Function App ──────────────────────────────────────────────────
echo "▶ Creating Function App '$FUNCAPP_NAME' (Node $NODE_VERSION, Consumption plan)..."
az functionapp create \
  --name "$FUNCAPP_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --storage-account "$STORAGE_NAME" \
  --consumption-plan-location "$LOCATION" \
  --runtime node \
  --runtime-version "$NODE_VERSION" \
  --functions-version 4 \
  --os-type Linux \
  -o none

# Lock in the runtime version explicitly to avoid trigger-sync BadRequest
az functionapp config set \
  --name "$FUNCAPP_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --linux-fx-version "NODE|$NODE_VERSION" \
  -o none

# ── 6. App Settings ──────────────────────────────────────────────────
echo "▶ Configuring app settings..."
az functionapp config appsettings set \
  --name "$FUNCAPP_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --settings \
    "AzureSignalRConnectionString=$SIGNALR_CONN" \
    "AzureWebJobsStorage=$STORAGE_CONN" \
    "FUNCTIONS_WORKER_RUNTIME=node" \
    "FUNCTIONS_EXTENSION_VERSION=~4" \
    "WEBSITE_NODE_DEFAULT_VERSION=~$NODE_VERSION" \
  -o none

# ── 7. Build & Deploy API ────────────────────────────────────────────
echo "▶ Building TypeScript..."
(cd "$(dirname "$0")/api" && npm install && npm run build)

echo "▶ Waiting for Function App to be ready..."
for i in $(seq 1 12); do
  STATE=$(az functionapp show \
    --name "$FUNCAPP_NAME" \
    --resource-group "$RESOURCE_GROUP" \
    --query "state" -o tsv 2>/dev/null || echo "Unknown")
  echo "  ($i/12) State: $STATE"
  if [ "$STATE" = "Running" ]; then break; fi
  sleep 10
done

echo "▶ Deploying Function App (zip deploy)..."
(cd "$(dirname "$0")/api" && func azure functionapp publish "$FUNCAPP_NAME" --node) || {
  echo "⚠  First deploy attempt failed, waiting 30s and retrying..."
  sleep 30
  (cd "$(dirname "$0")/api" && func azure functionapp publish "$FUNCAPP_NAME" --node)
}

FUNC_URL="https://$FUNCAPP_NAME.azurewebsites.net"

# ── 8. Deploy Frontend to Azure Storage Static Website ──────────────
echo ""
echo "▶ Enabling static website hosting on storage account..."
az storage blob service-properties update \
  --account-name "$STORAGE_NAME" \
  --account-key "$STORAGE_KEY" \
  --static-website \
  --index-document index.html \
  -o none

STATIC_URL=$(az storage account show \
  --name "$STORAGE_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --query "primaryEndpoints.web" -o tsv | sed 's|/$||')

# Patch app.js to point at the real Function App URL (different domain from static site)
FRONTEND_DIR="$(dirname "$0")/frontend"
sed "s|http://localhost:7071/api|$FUNC_URL/api|g" \
  "$FRONTEND_DIR/app.js" > /tmp/app_prod.js

# Upload all frontend files
az storage blob upload-batch \
  --account-name "$STORAGE_NAME" \
  --account-key "$STORAGE_KEY" \
  --destination '$web' \
  --source "$FRONTEND_DIR" \
  --overwrite \
  -o none

# Overwrite app.js with the patched production version
az storage blob upload \
  --account-name "$STORAGE_NAME" \
  --account-key "$STORAGE_KEY" \
  --container-name '$web' \
  --name "app.js" \
  --file /tmp/app_prod.js \
  --overwrite \
  -o none

# ── 9. Configure CORS on Function App ───────────────────────────────
echo "▶ Configuring CORS on Function App to allow frontend origin..."
az functionapp cors add \
  --name "$FUNCAPP_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --allowed-origins "$STATIC_URL" \
  -o none

# Also allow localhost for local dev
az functionapp cors add \
  --name "$FUNCAPP_NAME" \
  --resource-group "$RESOURCE_GROUP" \
  --allowed-origins "http://localhost:3000" \
  -o none

# ── Done ─────────────────────────────────────────────────────────────
echo ""
echo "╔══════════════════════════════════════════════════════════════╗"
echo "║                   ✅ Deployment Complete                     ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo ""
echo "  🌐 Frontend URL  : $STATIC_URL"
echo "  ⚡ Functions URL : $FUNC_URL"
echo "  📡 SignalR Name  : $SIGNALR_NAME"
echo "  🗂  Resource Group: $RESOURCE_GROUP"
echo ""
echo "  Open your browser: $STATIC_URL"
echo ""
echo "  To tear everything down:"
echo "  az group delete --name $RESOURCE_GROUP --yes --no-wait"
echo ""


