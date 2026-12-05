"use client";

import { useState } from "react";

import type { Comment } from "@/lib/papers";
import { formatDate } from "@/lib/papers";
import { renderInline } from "@/lib/inlineMarkdown";
import { CommentForm, type CommentEndpoint } from "./CommentForm";
import type { ReplyAnchor } from "@/lib/rfps/body";

type Props = {
  comments: Comment[];
  endpoint: CommentEndpoint;
  anchors?: ReplyAnchor[];
  selectedAnchor?: string;
};

export function CommentThread({ comments, endpoint, anchors, selectedAnchor }: Props) {
  const [replyingTo, setReplyingTo] = useState<string | null>(null);

  if (!comments.length) {
    return (
      <div className="py-12 text-center">
        <p className="font-display italic text-ink-soft text-lg">
          {selectedAnchor ? "No replies on this topic yet." : "No replies yet. Be the first to weigh in."}
        </p>
      </div>
    );
  }

  return (
    <ol className="divide-y divide-rule">
      {comments.map((c, i) => (
        <li key={c.id} className="py-7">
          <CommentItem
            comment={c}
            anchors={anchors}
            reply={Boolean(c.parentId)}
            index={i + 1}
            onReply={() => setReplyingTo(c.id === replyingTo ? null : c.id)}
            isReplying={replyingTo === c.id}
          />
          {replyingTo === c.id && (
            <div className="mt-4 md:pl-[16.6667%]">
              <CommentForm
                endpoint={endpoint}
                anchors={anchors}
                initialAnchor={selectedAnchor ?? anchors?.find(a => a.id === c.anchor)?.id}
                parentId={c.id}
                onPosted={() => setReplyingTo(null)}
                compact
              />
            </div>
          )}
          {c.replies?.length ? (
            <ol className="mt-5 pl-6 border-l-2 border-accent/40 space-y-5">
              {c.replies.map((r, j) => (
                <li key={r.id} className="pl-2">
                  <CommentItem
                    comment={r}
                    anchors={anchors}
                    index={i + 1}
                    subIndex={j + 1}
                    reply
                  />
                </li>
              ))}
            </ol>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function CommentItem({
  comment,
  anchors,
  index,
  subIndex,
  reply = false,
  onReply,
  isReplying,
}: {
  comment: Comment;
  anchors?: ReplyAnchor[];
  index: number;
  subIndex?: number;
  reply?: boolean;
  onReply?: () => void;
  isReplying?: boolean;
}) {
  const ref = subIndex
    ? `${String(index).padStart(2, "0")}.${String(subIndex).padStart(2, "0")}`
    : String(index).padStart(2, "0");
  const target = comment.anchor && anchors?.find(a => a.id === comment.anchor);

  return (
    <div className="grid grid-cols-12 gap-3 md:gap-4 wrap-anywhere">
      <div className="col-span-12 md:col-span-2 md:text-right flex md:block items-baseline gap-3 flex-wrap">
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-faint">
          §{ref}
        </div>
        <div className="text-[14px] text-ink font-medium md:mt-1">
          {comment.author}
        </div>
        <div className="font-mono text-[11px] text-ink-faint md:mt-0.5">
          @{comment.handle}
        </div>
        <div className="font-mono text-[11px] text-ink-faint md:mt-2">
          {formatDate(comment.date)}
        </div>
        {comment.anchor && (
          <div className="md:mt-2 font-mono text-[11px] text-accent-deep">
            {target
              ? <a href={`#${target.id}`} className="inline-flex min-h-11 items-center link-underline">on {target.label}</a>
              : <span>on {comment.anchor}</span>}
          </div>
        )}
      </div>
      <div className="col-span-12 md:col-span-10">
        <p className="text-[15px] sm:text-[15.5px] leading-[1.7] text-ink">
          {renderInline(comment.body)}
        </p>
        {!reply && onReply && (
          <div className="mt-3 flex items-center gap-4 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-faint">
            <button
              type="button"
              onClick={onReply}
              className="min-h-11 hover:text-accent transition-colors"
            >
              {isReplying ? "Cancel" : "Reply"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
