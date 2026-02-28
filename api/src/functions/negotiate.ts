import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';

export async function negotiate(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  context.log('negotiate function triggered');

  // The SignalR connection info is injected via input binding
  // Access it from extraInputs
  const connectionInfo = context.extraInputs.get('signalRConnectionInfo');

  return {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(connectionInfo),
  };
}

app.http('negotiate', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'negotiate',
  extraInputs: [
    {
      type: 'signalRConnectionInfo',
      name: 'signalRConnectionInfo',
      hubName: 'feed',
      connectionStringSetting: 'AzureSignalRConnectionString',
    } as any,
  ],
  handler: negotiate,
});

