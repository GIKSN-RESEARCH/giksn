import { countComments, type Comment } from "@/lib/papers";
import type { ReplyAnchor } from "@/lib/rfps/body";
import { CommentForm, type CommentEndpoint } from "./CommentForm";
import { CommentThread } from "./CommentThread";
import { RfpConversation } from "./rfps/RfpConversation";

export function Conversation({
  comments,
  endpoint,
  anchors,
  note = "Read first, then reply. Disagreement is welcome. Performance isn't.",
}: {
  comments: Comment[];
  endpoint: CommentEndpoint;
  anchors?: ReplyAnchor[];
  note?: string;
}) {
  if (anchors) {
    return <RfpConversation comments={comments} endpoint={endpoint} anchors={anchors} />;
  }
  const count = countComments(comments);
  return (
    <section id="conversation" aria-labelledby="conversation-title" className="scroll-mt-20 mt-12 sm:mt-16 pt-8 sm:pt-10 border-t border-rule">
      <div className="flex items-end justify-between mb-2 flex-wrap gap-3">
        <div>
          <div className="kicker mb-2">The conversation</div>
          <h2 id="conversation-title" className="headline text-[1.6rem] sm:text-[2rem] md:text-[2.4rem]">
            {count === 0 ? "No replies yet" : count === 1 ? "One reply" : `${count} replies`}
          </h2>
        </div>
        <p className="font-display italic text-ink-soft text-[14px] sm:text-[15px] max-w-[42ch]">
          {note}
        </p>
      </div>
      <div className="mt-8">
        <CommentThread comments={comments} endpoint={endpoint} />
      </div>
      <CommentForm endpoint={endpoint} />
    </section>
  );
}
