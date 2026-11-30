import Link from "next/link";
import type { ReactNode } from "react";
import { shortDate } from "@/lib/papers";
import { rfpStatusLabel, type Rfp } from "@/lib/rfps/types";
import type { RfpAuthor } from "@/lib/rfps/author";
import { buildTime } from "./RfpNotice";

function Meta({ name, children }: { name: string; children: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3 border-b border-rule py-2.5">
    <dt className="shrink-0 uppercase tracking-[0.1em] text-ink-soft">{name}</dt>
    <dd className="min-w-0 text-right wrap-anywhere">{children}</dd>
  </div>;
}

export function RfpRail({ rfp, dependencies, dependents, replies, author }: {
  rfp: Rfp; dependencies: Rfp[]; dependents: Rfp[]; replies: number; author: RfpAuthor | null;
}) {
  return <div className="rfp-rail-details space-y-8">
    <section aria-label="RFP metadata">
      <h2 className="kicker !text-ink-soft">Metadata</h2>
      <dl className="mt-1 font-mono text-xs">
        <Meta name="Reference">{rfp.id}</Meta>
        <Meta name="Project">{rfp.projectLabel}</Meta>
        {rfp.area && <Meta name="Area">{rfp.area}</Meta>}
        <Meta name="Status"><span className={rfp.status === "Open for proposals" ? "text-accent-deep" : undefined}>{rfpStatusLabel(rfp.status,rfp.starter)}</span></Meta>
        {(rfp.opens || rfp.closes) && <Meta name="Window">{[rfp.opens && shortDate(rfp.opens),rfp.closes && shortDate(rfp.closes)].filter(Boolean).join(" to ")}</Meta>}
        {rfp.estBuild && <Meta name="Est. build">{buildTime(rfp.estBuild)}</Meta>}
        {rfp.skills.length > 0 && <Meta name="Skills">{rfp.skills.join(", ")}</Meta>}
        {author && <Meta name="Author">{author.name ?? "@" + author.handle}</Meta>}
        {author?.x && <Meta name="Contact"><a href={"https://x.com/" + author.x} className="link-underline">X @{author.x}</a></Meta>}
        {!!dependencies.length && <Meta name="Depends on">{dependencies.map(d => <Link key={d.slug} href={"/rfps/" + d.slug} className="ml-2 inline-flex min-h-11 items-center link-underline">{d.id}</Link>)}</Meta>}
        {!!dependents.length && <Meta name="Unblocks">{dependents.map(d => <Link key={d.slug} href={"/rfps/" + d.slug} aria-label={d.id + " " + d.title} className="ml-2 inline-flex min-h-11 items-center link-underline">{d.number}</Link>)}</Meta>}
        <Meta name="Decision">{rfp.decision || <span className="text-ink-soft">Pending</span>}</Meta>
        <Meta name="Discussion"><a href="#conversation" className="link-underline">The conversation</a></Meta>
        <Meta name="Proposals">{rfp.proposalCount}</Meta><Meta name="Replies">{replies}</Meta>
      </dl>
    </section>
    <section aria-label="Citation">
      <h2 className="kicker mb-3 !text-ink-soft">Cite this RFP</h2>
      <code className="block bg-tint p-3 text-xs wrap-anywhere">giksn.com/rfps/{rfp.slug}</code>
    </section>
    {rfp.history.length > 0 && <section aria-label="History">
      <h2 className="kicker mb-3 !text-ink-soft">History</h2>
      <ol className="space-y-2 text-[13px] text-ink-soft">{rfp.history.slice(0,5).map((h, i) =>
        <li key={i} className="wrap-anywhere"><time dateTime={h.date}>{shortDate(h.date)}</time> · {h.message.split("\n",1)[0]}</li>)}</ol>
    </section>}
  </div>;
}
