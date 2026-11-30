import { formatDate, shortDate } from "@/lib/papers";
import { proposalWindowState, type Rfp } from "@/lib/rfps/types";

export const primaryAction = "inline-flex min-h-11 items-center justify-center bg-accent-deep px-5 py-2 text-center font-mono text-[11px] uppercase tracking-[0.14em] !text-paper hover:bg-ink";
const secondary = "inline-flex min-h-11 items-center justify-center border border-ink px-5 py-2 font-mono text-[11px] uppercase tracking-[0.14em] hover:bg-paper";
export function buildTime(value: string) { return value.replace(/(\d)\s*-\s*(?=\d)/g, "$1–"); }

export function RfpNotice({ rfp, buildAnchor, today }: { rfp: Rfp; buildAnchor?: string; today?: string }) {
  const window = proposalWindowState(rfp, today);
  let label: string = rfp.status;
  let copy;
  switch (rfp.status) {
    case "Open for proposals":
      if (window === "closed" && rfp.closes) label = "Proposals closed " + formatDate(rfp.closes);
      else if (window === "upcoming" && rfp.opens) label = "Proposals open " + formatDate(rfp.opens);
      else if (rfp.closes) label += " until " + formatDate(rfp.closes);
      copy = <>The design has settled enough to build. Comment on any part of it{window === "open" && <>, or send a proposal to build {buildAnchor
        ? <>one of the pieces listed under <a href={"#" + buildAnchor} className="link-underline">What we need built</a></>
        : "one of the pieces described here"}</>}. Nothing here exists yet.</>;
      break;
    case "Draft": copy = "This RFP is a draft. Nothing in it is built yet. Replies shape it."; break;
    case "Final comment": label = "Final comment period"; copy = "This RFP is in its final comment period. Reply now if you want to influence the decision."; break;
    case "Accepted": copy = "This RFP was accepted." + (rfp.decision ? " Decision: " + rfp.decision : ""); break;
    case "Closed": copy = "This RFP was closed and is kept on record." + (rfp.decision ? " Decision: " + rfp.decision : ""); break;
  }
  const showReply = ["Draft", "Final comment", "Open for proposals"].includes(rfp.status);
  return <section aria-label="RFP status" className="mt-8 flex flex-wrap border border-accent bg-accent-wash/60">
    <div className="min-w-0 grow basis-[32rem] px-4 py-5 sm:px-7 sm:py-6">
      <h2 className="kicker !text-accent-deep">{label}</h2>
      <p className="mt-2 max-w-[75ch] wrap-anywhere text-base leading-relaxed">{copy}</p>
      {showReply && <div className="mt-4 flex flex-wrap gap-3">
        {window === "open" && <a className={primaryAction} href="#respond">Send a proposal →</a>}
        <a className={secondary} href="#conversation">Reply ↓</a>
      </div>}
    </div>
    {(rfp.opens || rfp.closes) && <dl aria-label="Proposal window" className="rfp-window grid min-w-0 grow basis-[32rem] grid-cols-2 sm:grid-cols-4">
      {[
        ["Opens", rfp.opens ? shortDate(rfp.opens) : "—"],
        ["Closes", rfp.closes ? shortDate(rfp.closes) : "—"],
        ["Est. build", rfp.estBuild ? buildTime(rfp.estBuild) : "—"],
        ["Proposals", String(rfp.proposalCount)],
      ].map(([name, value]) => <div key={name} className="min-w-0 border-l border-t border-rule p-4 xl:border-t-0 xl:py-6">
        <dt className="kicker whitespace-nowrap !text-ink-soft">{name}</dt>
        <dd title={value} className={`mt-2 truncate whitespace-nowrap font-display text-lg sm:text-xl ${name === "Closes" ? "text-accent-deep" : ""}`}>{value}</dd>
      </div>)}
    </dl>}
  </section>;
}
