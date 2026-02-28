# AzureFeed ⚡ — Deployment Guide included

A Twitter-like real-time feed built with **Azure Functions** (Node.js v4 model) and **Azure SignalR Service**. Users can post tweets, like them, and comment — all updates are pushed live to every connected browser via WebSocket.

---

## Features

- 📝 **Post** short messages (up to 280 chars)
- ❤️ **Like / unlike** posts (toggle)
- 💬 **Comment** on any post
- ⚡ **Real-time** — all actions broadcast instantly to all connected clients via SignalR
- 🎨 Dark-mode Twitter-inspired UI (no framework, plain HTML/CSS/JS)

---

## Project Structure

```
azure-functions-signalr/
├── api/                          ← Azure Functions backend (TypeScript)
│   ├── src/
│   │   ├── functions/
│   │   │   ├── negotiate.ts      ← /api/negotiate  – SignalR client token
│   │   │   ├── getFeed.ts        ← GET /api/feed   – initial feed load
│   │   │   ├── postTweet.ts      ← POST /api/posts
│   │   │   ├── likePost.ts       ← POST /api/posts/{id}/like
│   │   │   └── addComment.ts     ← POST /api/posts/{id}/comments
│   │   └── store.ts              ← in-memory data store
│   ├── host.json
│   ├── local.settings.json       ← ⚠ add your SignalR connection string here
│   ├── tsconfig.json
│   └── package.json
└── frontend/
    ├── index.html
    ├── style.css
    └── app.js
```

---

## Prerequisites

| Tool | Version |
|------|---------|
| Node.js | 18 or 20 LTS |
| Azure Functions Core Tools | v4 |
| An Azure SignalR Service instance | Free tier is fine |

Install Core Tools:
```bash
npm install -g azure-functions-core-tools@4 --unsafe-perm true
```

---

## Setup

### 1. Create an Azure SignalR Service

1. Go to the [Azure Portal](https://portal.azure.com)
2. Create a **SignalR Service** resource (Free tier → 20 connections, good for dev)
3. Set **Service Mode** to **Serverless**
4. Copy the **Connection String** from *Settings → Keys*

### 2. Configure the API

Edit `api/local.settings.json` and replace the placeholder:

```json
"AzureSignalRConnectionString": "Endpoint=https://<YOUR_NAME>.service.signalr.net;AccessKey=<KEY>;Version=1.0;"
```

### 3. Install dependencies & build

```bash
cd api
npm install
npm run build
```

### 4. Start the Functions host

```bash
cd api
npm start
# or: func start
```

The API will be available at `http://localhost:7071/api/...`

### 5. Open the frontend

Just open `frontend/index.html` in your browser (double-click, or use any static server):

```bash
# Optional: serve with npx
npx serve frontend
```

Open multiple browser tabs to see real-time sync in action!

---

## API Reference

| Method | Route | Description |
|--------|-------|-------------|
| GET/POST | `/api/negotiate` | Returns SignalR connection info |
| GET | `/api/feed` | Returns all posts (newest first) |
| POST | `/api/posts` | Create a post `{ authorName, content }` |
| POST | `/api/posts/{id}/like` | Like/unlike `{ userId, action: "like"\|"unlike" }` |
| POST | `/api/posts/{id}/comments` | Add comment `{ authorName, content }` |

## SignalR Events (client receives)

| Event | Payload |
|-------|---------|
| `newPost` | Full `Post` object |
| `postLiked` | `{ postId, likes, likedBy }` |
| `commentAdded` | `{ postId, comment }` |

---

## 🚀 Deploy to Azure

### Option A — One-command automated deploy (recommended)

A `deploy.sh` script provisions all Azure resources and deploys both the API and frontend automatically.

**Prerequisites:**
```bash
# 1. Install Azure CLI  (already installed if you ran func start)
curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash  # Debian/Ubuntu
# or: https://learn.microsoft.com/en-us/cli/azure/install-azure-cli

# 2. Log in
az login

# 3. Confirm your subscription
az account show
```

**Run the script:**
```bash
# Default: resource group "azurefeed-rg" in "eastus"
./deploy.sh

# Custom resource group and region
./deploy.sh my-resource-group westeurope
```

The script will:
1. Create a **Resource Group**
2. Create a **Storage Account** (used by Functions + hosts the frontend as a static website)
3. Create an **Azure SignalR Service** (Free tier, Serverless mode)
4. Create a **Function App** (Consumption plan, Node 20, Linux)
5. Set all **app settings** (connection strings, etc.)
6. Build & **zip-deploy the API** via `func azure functionapp publish`
7. Upload the **frontend** to Azure Blob static website (patching the API URL automatically)
8. Configure **CORS** on the Function App

At the end it prints your live URLs:
```
🌐 Frontend URL  : https://<storage>.z13.web.core.windows.net
⚡ Functions URL : https://<funcapp>.azurewebsites.net
```

---

### Option B — Manual step-by-step

#### Step 1 — Create resources in the Azure Portal

| Resource | Settings |
|----------|----------|
| **Resource Group** | Any name, any region |
| **Storage Account** | Standard LRS — enable *Static website* under *Data management → Static website*, set index doc to `index.html` |
| **SignalR Service** | Free_F1 SKU, **Service Mode = Serverless**, CORS = `*` (for dev) |
| **Function App** | Runtime = Node.js 20, OS = Linux, Plan = Consumption, Functions version = 4 |

#### Step 2 — Configure the Function App settings

In the Azure Portal → your Function App → **Settings → Environment variables**, add:

| Name | Value |
|------|-------|
| `AzureSignalRConnectionString` | Connection string from SignalR → Keys |
| `AzureWebJobsStorage` | Connection string from Storage Account → Access keys |
| `FUNCTIONS_WORKER_RUNTIME` | `node` |
| `WEBSITE_NODE_DEFAULT_VERSION` | `~20` |

#### Step 3 — Build & deploy the API

```bash
cd api
npm install
npm run build

# Deploy (replace <FUNCAPP_NAME> with your Function App name)
func azure functionapp publish <FUNCAPP_NAME> --node
```

#### Step 4 — Deploy the frontend

Edit `frontend/app.js` line 2 — change the API base URL:
```js
// Before (local):
const API_BASE = 'http://localhost:7071/api';

// After (production):
const API_BASE = 'https://<FUNCAPP_NAME>.azurewebsites.net/api';
```

Then upload `frontend/` to the `$web` container of your storage account:
```bash
az storage blob upload-batch \
  --account-name <STORAGE_NAME> \
  --destination '$web' \
  --source ./frontend \
  --overwrite
```

#### Step 5 — Configure CORS on the Function App

In the Portal → Function App → **API → CORS**, add your static website URL (e.g. `https://<storage>.z13.web.core.windows.net`).

Or via CLI:
```bash
az functionapp cors add \
  --name <FUNCAPP_NAME> \
  --resource-group <RG_NAME> \
  --allowed-origins "https://<storage>.z13.web.core.windows.net"
```

---

### Tear down / clean up

Delete everything with one command:
```bash
az group delete --name <RESOURCE_GROUP> --yes --no-wait
```

---

## 💰 Cost estimate (Free tier)

| Resource | SKU | Cost |
|----------|-----|------|
| SignalR Service | Free_F1 | **$0/month** (20 connections, 20k msg/day) |
| Function App | Consumption | **$0/month** (1M free executions/month) |
| Storage Account | Standard LRS | ~$0.02/month (tiny) |
| **Total** | | **< $0.05/month** |

---

## Notes

- **In-memory store**: posts are lost when the Functions host restarts. This is by design for simplicity.
- **No auth**: any name can be entered. `userId` for like-tracking is stored in `localStorage`.
- **CORS**: set to `*` in `local.settings.json` for local dev. Restrict to your frontend URL in production.

