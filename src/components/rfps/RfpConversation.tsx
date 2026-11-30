"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { countComments, type Comment } from "@/lib/papers";
import type { ReplyAnchor } from "@/lib/rfps/body";
import { repliesOnAnchor } from "@/lib/rfps/replyFilter";
import { CommentForm } from "../CommentForm";
import { CommentThread } from "../CommentThread";

type Props = { comments: Comment[]; endpoint: string; anchors: ReplyAnchor[] };

export function RfpConversation(props: Props) {
  const on = useSearchParams().get("on");
  const path = usePathname();
  return <RfpConversationView {...props} on={on} path={path} />;
}

export function RfpConversationView({ comments, endpoint, anchors, on, path }: Props & {
  on?: string | null; path?: string;
}) {
  const selected = anchors.find(a => a.id === on);
  const visible = on ? repliesOnAnchor(comments, on) : comments;
  const count = countComments(visible);
  return (
    <section id="conversation" aria-labelledby="conversation-title" className="mt-12 scroll-mt-20 border-t-2 border-ink pt-5 sm:mt-16">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="conversation-title" className="headline text-[1.6rem] sm:text-[2rem]">The conversation</h2>
        <span aria-live="polite" className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft">
          {count} {count === 1 ? "reply" : "replies"}
        </span>
      </div>
      {on && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 border-b border-rule font-mono text-[12px] text-ink-soft wrap-anywhere">
          <span>Replies on {selected?.label ?? on}</span>
          <a href={`${path}#conversation`} className="inline-flex min-h-11 items-center link-underline">Show all replies</a>
        </div>
      )}
      <div className="mt-5">
        <CommentThread comments={visible} endpoint={endpoint} anchors={anchors} selectedAnchor={selected?.id} />
      </div>
      <CommentForm endpoint={endpoint} anchors={anchors} initialAnchor={selected?.id} />
    </section>
  );
}
