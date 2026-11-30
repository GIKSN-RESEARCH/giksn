import Link from "next/link";
import { windowText } from "@/lib/rfps/listing";
import type { Rfp } from "@/lib/rfps/types";
import { RfpStatusBadge } from "./RfpStatusBadge";

export function RfpRow({ rfp, replies, index }: { rfp: Rfp; replies: number; index: number }) {
  const footer = [
    windowText(rfp),
    rfp.dependsOn.length ? "Depends on " + rfp.dependsOn.join(", ") : "No dependencies",
    rfp.proposalCount + (rfp.proposalCount === 1 ? " proposal" : " proposals"),
    replies + (replies === 1 ? " reply" : " replies"),
    rfp.readMinutes + " min read",
  ].filter(Boolean);
  return <article className="border-b border-rule">
    <Link href={"/rfps/" + rfp.slug} className="group grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2 py-6 sm:grid-cols-[3.5rem_minmax(0,1fr)] sm:py-8 hover:bg-tint/50 transition-colors">
      <span className="mt-0.5 font-mono text-[12px] tabular-nums text-ink-soft">{String(index + 1).padStart(2, "0")}</span>
      <div className="min-w-0 space-y-3.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-[11px] uppercase tracking-[0.14em]">
          <span className="text-accent-deep">{rfp.id}</span>
          <RfpStatusBadge status={rfp.status} starter={rfp.starter} />
          <span><span aria-hidden="true">● </span>{rfp.projectLabel}</span>
          {rfp.area && <span className="text-ink-soft wrap-anywhere">{rfp.area}</span>}
        </div>
        <h3 className="font-display font-medium leading-[1.15] tracking-[-0.02em] text-[1.4rem] sm:text-[1.75rem] group-hover:text-accent-deep wrap-anywhere">{rfp.title}</h3>
        <p className="max-w-[760px] text-[15px] leading-[1.65] text-ink-soft sm:text-[16px] line-clamp-3 wrap-anywhere">{rfp.summary}</p>
        {rfp.skills.length > 0 && <ul aria-label="Skills" className="flex flex-wrap gap-2">
          {rfp.skills.map((skill) => <li key={skill} className="max-w-full bg-tint px-2 py-1 font-mono text-xs text-ink-soft wrap-anywhere">{skill}</li>)}
        </ul>}
        <p className="font-mono text-[10px] leading-6 uppercase tracking-[0.14em] text-ink-soft wrap-anywhere">
          {footer.join(" · ")}
        </p>
      </div>
    </Link>
  </article>;
}
