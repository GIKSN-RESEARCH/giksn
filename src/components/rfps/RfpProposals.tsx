import { formatDate, shortDate } from "@/lib/papers";
import { proposalWindowState, type Rfp } from "@/lib/rfps/types";
import type { TocEntry } from "@/lib/rfps/body";
import { ProposalForm } from "./ProposalForm";
import { RfpHeading } from "./RfpBody";

const guide = [
  ["Who you are.", "Handle, past Rust work and time you can give per week."],
  ["Scope.", "Which items from What we need built you will build."],
  ["Approach.", "Where you agree with the design and where you would change it."],
  ["Milestones.", "Two to four, each one a mergeable pull request."],
  ["Verification.", "Which tests from How it will be verified each milestone adds."],
];

export function HowToRespond({ rfp, heading, count }: { rfp: Rfp; heading: TocEntry; count?: number }) {
  const state = proposalWindowState(rfp);
  return <section className="rfp-response">
    <div className="prose-body rfp-prose"><RfpHeading heading={heading} count={count} /></div>
    {rfp.status === "Draft" ? <p className="leading-relaxed"><a href="#conversation" className="link-underline">Replies go in the conversation below.</a> Proposals open once the design settles.</p> : <>
      <p className="leading-relaxed"><a href="#conversation" className="link-underline">Comments go in the conversation below.</a> To propose building part of this RFP, include these five parts:</p>
      <ol className="mt-4 border border-rule">{guide.map(([title, text], i) => <li key={title} className="grid grid-cols-[24px_1fr] gap-3 border-b border-rule p-3 text-sm leading-relaxed last:border-0 sm:grid-cols-[32px_1fr] sm:px-4">
        <span className="font-mono text-xs text-accent-deep">{String(i + 1).padStart(2, "0")}</span><span><strong>{title}</strong> {text}</span>
      </li>)}</ol>
      {state === "open" ? <ProposalForm slug={rfp.slug} /> : <p className="mt-5 text-sm text-ink-soft">
        {state === "upcoming" && rfp.opens ? "Proposals open " + formatDate(rfp.opens) : rfp.closes ? "Proposals closed " + formatDate(rfp.closes) : "Proposals are closed."}
      </p>}
    </>}
  </section>;
}

const proposalStyles = {
  New: "border-rule text-ink-soft", "In review": "border-accent-deep text-accent-deep",
  Accepted: "border-ink bg-ink !text-paper", Declined: "border-dashed border-ink-soft text-ink-soft",
};

export function Proposals({ rfp, counts = {} }: { rfp: Rfp; counts?: Record<string,number> }) {
  if (!rfp.proposals.length && (rfp.status === "Closed" || rfp.status === "Accepted")) return null;
  const sorted = [...rfp.proposals].sort((a,b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  return <section id="proposals" className="mt-12 scroll-mt-20 border-t-2 border-ink pt-5 sm:mt-16">
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
      <h2 className="headline text-[1.7rem]">Proposals</h2><span className="kicker !text-ink-soft">{rfp.proposalCount} received{rfp.closes && " · closes " + shortDate(rfp.closes)}</span>
    </div>
    {sorted.length === 0 && <p className="text-sm text-ink-soft">No proposals yet. {proposalWindowState(rfp) === "open" && <a className="link-underline" href="#respond">Send a proposal →</a>}</p>}
    {sorted.map(p => {
      const replies = counts["proposal-" + p.id] ?? p.replies;
      return <div key={p.id} id={"proposal-" + p.id} className="scroll-mt-20 border-b border-rule py-4">
      <details>
        <summary className="grid min-h-11 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
          <span className="min-w-0 wrap-anywhere">
            <span className="kicker block !text-ink-soft">@{p.author.replace(/^@/, "")} · {shortDate(p.createdAt)}</span>
            <span className="mt-1 block font-display text-xl font-medium text-ink link-underline">{p.title}</span>
          </span>
          <span className={`border px-2 py-1 font-mono text-[10px] uppercase tracking-widest ${proposalStyles[p.state]}`}>{p.state}</span>
        </summary>
        <dl className="my-3 space-y-3 border-l border-rule pl-4">
          {[["Availability",p.availability],["Approach",p.approach],["Milestones",p.milestones],["Verification",p.verification]].map(([label,value]) =>
            value && <div key={label}><dt className="kicker !text-ink-soft">{label}</dt><dd className="mt-1 whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed">{value}</dd></div>)}
        </dl>
      </details>
      <p className="text-sm text-ink-soft wrap-anywhere">{p.scope && <>{p.scope} · </>}<a className="inline-flex min-h-11 items-center link-underline" href={`?on=proposal-${p.id}#conversation`}>{replies} {replies === 1 ? "reply" : "replies"}</a></p>
    </div>;})}
  </section>;
}
