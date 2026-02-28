import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { addLike, removeLike } from '../store';

export async function likePost(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  context.log('likePost function triggered');

  const postId = request.params.id;
  if (!postId) {
    return { status: 400, body: 'Post ID is required' };
  }

  let body: { userId?: string; action?: 'like' | 'unlike' };
  try {
    body = (await request.json()) as { userId?: string; action?: 'like' | 'unlike' };
  } catch {
    return { status: 400, body: 'Invalid JSON body' };
  }

  const { userId, action = 'like' } = body;
  if (!userId) {
    return { status: 400, body: 'userId is required' };
  }

  const post = action === 'unlike'
    ? removeLike(postId, userId)
    : addLike(postId, userId);

  if (!post) {
    return { status: 404, body: 'Post not found' };
  }

  // Broadcast updated like count to all SignalR clients
  context.extraOutputs.set('signalRMessages', [
    {
      target: 'postLiked',
      arguments: [{ postId, likes: post.likes, likedBy: post.likedBy }],
    },
  ]);

  return {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ postId, likes: post.likes, likedBy: post.likedBy }),
  };
}

app.http('likePost', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'posts/{id}/like',
  extraOutputs: [
    {
      type: 'signalR',
      name: 'signalRMessages',
      hubName: 'feed',
      connectionStringSetting: 'AzureSignalRConnectionString',
    } as any,
  ],
  handler: likePost,
});

