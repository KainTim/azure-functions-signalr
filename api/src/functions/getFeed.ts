import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { getFeed } from '../store';

export async function getFeedHandler(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  context.log('getFeed function triggered');

  return {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(getFeed()),
  };
}

app.http('getFeed', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'feed',
  handler: getFeedHandler,
});

