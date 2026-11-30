import Link from "next/link";
import { shortDate } from "@/lib/papers";
import type { Rfp } from "@/lib/rfps/types";
import { RfpStatusBadge } from "./RfpStatusBadge";

export function RfpRow({ rfp, replies }: { rfp: Rfp; replies: number }) {
  return (
    <article className="group border-b border-rule last:border-b-0 -mx-3 sm:-mx-5">
      <Link href={`/rfps/${rfp.slug}`} className="grid grid-cols-12 gap-3 sm:gap-4 px-3 py-5 sm:px-5 sm:py-7 hover:bg-tint/60 transition-colors">
        <div className="col-span-12 md:col-span-2 min-w-0 font-mono text-[12px] tracking-[0.14em] text-accent-deep">{rfp.id}</div>
        <div className="col-span-12 md:col-span-7 min-w-0">
          <div className="flex items-center gap-3 mb-2 flex-wrap">
            <RfpStatusBadge status={rfp.status} starter={rfp.starter} />
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft">{rfp.projectLabel}</span>
          </div>
          <h2 className="font-display font-semibold leading-[1.12] tracking-[-0.02em] text-[1.25rem] sm:text-[1.55rem] md:text-[1.7rem] group-hover:text-accent-deep wrap-anywhere">{rfp.title}</h2>
          <p className="mt-2 sm:mt-3 max-w-[58ch] text-[14px] sm:text-[15px] leading-[1.6] text-ink-soft line-clamp-3 wrap-anywhere">{rfp.summary}</p>
          {rfp.dependsOn.length > 0 && <p className="mt-3 font-mono text-[11px] text-ink-soft">Depends on {rfp.dependsOn.join(", ")}</p>}
        </div>
        <div className="col-span-12 md:col-span-3 md:text-right flex flex-wrap md:block gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft">
          {rfp.created && <div><time dateTime={rfp.created}>{shortDate(rfp.created)}</time></div>}
          {rfp.author && <div className="md:mt-1 text-[14px] font-body normal-case tracking-normal text-ink wrap-anywhere">@{rfp.author}</div>}
          <div className="md:mt-3">{replies === 0 ? "No replies" : replies === 1 ? "1 reply" : `${replies} replies`} · {rfp.readMinutes} min read</div>
        </div>
      </Link>
    </article>
  );
}
