import { v4 as uuidv4 } from 'uuid';

export interface Comment {
  id: string;
  authorName: string;
  content: string;
  timestamp: string;
}

export interface Post {
  id: string;
  authorName: string;
  content: string;
  timestamp: string;
  likes: number;
  likedBy: string[];
  comments: Comment[];
}

// In-memory store (resets on cold start)
export const posts: Post[] = [];

export function createPost(authorName: string, content: string): Post {
  const post: Post = {
    id: uuidv4(),
    authorName,
    content,
    timestamp: new Date().toISOString(),
    likes: 0,
    likedBy: [],
    comments: [],
  };
  posts.unshift(post); // newest first
  return post;
}

export function getPost(id: string): Post | undefined {
  return posts.find((p) => p.id === id);
}

export function addLike(postId: string, userId: string): Post | null {
  const post = getPost(postId);
  if (!post) return null;
  if (!post.likedBy.includes(userId)) {
    post.likes++;
    post.likedBy.push(userId);
  }
  return post;
}

export function removeLike(postId: string, userId: string): Post | null {
  const post = getPost(postId);
  if (!post) return null;
  const idx = post.likedBy.indexOf(userId);
  if (idx !== -1) {
    post.likes--;
    post.likedBy.splice(idx, 1);
  }
  return post;
}

export function addComment(postId: string, authorName: string, content: string): Comment | null {
  const post = getPost(postId);
  if (!post) return null;
  const comment: Comment = {
    id: uuidv4(),
    authorName,
    content,
    timestamp: new Date().toISOString(),
  };
  post.comments.push(comment);
  return comment;
}

export function getFeed(): Post[] {
  return posts;
}

