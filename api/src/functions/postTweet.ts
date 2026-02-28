import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { createPost } from '../store';

export async function postTweet(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  context.log('postTweet function triggered');

  let body: { authorName?: string; content?: string };
  try {
    body = (await request.json()) as { authorName?: string; content?: string };
  } catch {
    return { status: 400, body: 'Invalid JSON body' };
  }

  const { authorName, content } = body;
  if (!authorName || !content) {
    return { status: 400, body: 'authorName and content are required' };
  }

  const post = createPost(authorName.trim(), content.trim());

  // Broadcast to all SignalR clients
  context.extraOutputs.set('signalRMessages', [
    {
      target: 'newPost',
      arguments: [post],
    },
  ]);

  return {
    status: 201,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(post),
  };
}

app.http('postTweet', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'posts',
  extraOutputs: [
    {
      type: 'signalR',
      name: 'signalRMessages',
      hubName: 'feed',
      connectionStringSetting: 'AzureSignalRConnectionString',
    } as any,
  ],
  handler: postTweet,
});

