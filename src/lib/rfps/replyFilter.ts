import type { Comment } from "../papers";

/** Children may be pinned to a different topic from their parent. Keep every match
 * visible, promoting matching children while retaining their original parentId. */
export function repliesOnAnchor(comments: Comment[], id: string): Comment[] {
  return comments.flatMap(comment => {
    const replies = (comment.replies ?? []).filter(reply => reply.anchor === id);
    return comment.anchor === id ? [{ ...comment, replies }] : replies;
  });
}
