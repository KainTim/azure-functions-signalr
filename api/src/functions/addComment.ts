import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { addComment } from '../store';

export async function addCommentHandler(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  context.log('addComment function triggered');

  const postId = request.params.id;
  if (!postId) {
    return { status: 400, body: 'Post ID is required' };
  }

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

  const comment = addComment(postId, authorName.trim(), content.trim());
  if (!comment) {
    return { status: 404, body: 'Post not found' };
  }

  // Broadcast new comment to all SignalR clients
  context.extraOutputs.set('signalRMessages', [
    {
      target: 'commentAdded',
      arguments: [{ postId, comment }],
    },
  ]);

  return {
    status: 201,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ postId, comment }),
  };
}

app.http('addComment', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'posts/{id}/comments',
  extraOutputs: [
    {
      type: 'signalR',
      name: 'signalRMessages',
      hubName: 'feed',
      connectionStringSetting: 'AzureSignalRConnectionString',
    } as any,
  ],
  handler: addCommentHandler,
});

