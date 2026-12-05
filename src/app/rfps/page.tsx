import type { Metadata } from "next";
import Link from "next/link";
import { CategoryNav } from "@/components/CategoryNav";
import { Footer } from "@/components/Footer";
import { Masthead } from "@/components/Masthead";
import { RfpListFilters } from "@/components/rfps/RfpListFilters";
import { RfpPagination } from "@/components/rfps/RfpPagination";
import { RfpRow } from "@/components/rfps/RfpRow";
import { RfpStats } from "@/components/rfps/RfpStats";
import { getRfpReplyCounts } from "@/db/queries";
import { getRfps } from "@/lib/rfps";
import { filterRfps, type ListingQuery } from "@/lib/rfps/listing";
import { RFP_PROJECTS } from "@/lib/rfps/types";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "Requests for Proposals · GIKSN Research",
  description: "Read and discuss public designs for ThinkGraph and the inference engine.",
  alternates: { canonical: "/rfps" },
};

const processSteps = [
  ["Initial design", "The design is open for replies. It will change."],
  ["Open for proposals", "The design has settled. Anyone can propose to build a part of it until the closing date."],
  ["Final comment", "Seven days for last objections before a decision."],
  ["Accepted or closed", "The decision and its reasons are written into the RFP."],
];

export default async function RfpsPage({ searchParams }: { searchParams: Promise<ListingQuery> }) {
  const [all, query, counts] = await Promise.all([getRfps(), searchParams, getRfpReplyCounts()]);
  const { filters, rows, count, page, start, totalPages } = filterRfps(all, query);
  return <>
    <Masthead />
    <CategoryNav active="RFPS" />
    <main className="w-full mx-auto max-w-360 px-4 sm:px-6 lg:px-10 pt-8 sm:pt-14 pb-14 sm:pb-24">
      <header className="grid items-end gap-7 border-b border-rule pb-8 sm:pb-11 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,24rem)] lg:gap-12">
        <div className="min-w-0">
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-accent-deep">Requests for Proposals</div>
          <h1 className="headline mt-3 text-[clamp(2.1rem,5.4vw,4rem)]">Designs before code.</h1>
          <p className="mt-5 max-w-[640px] text-[16px] leading-[1.65] text-ink-soft sm:text-[18px]">
            Every part of ThinkGraph and the inference engine starts here as an RFP. Each one describes the problem, a proposed design and what needs to be built. Read one, discuss it in the replies or send a proposal to build part of it.
          </p>
        </div>
        <RfpStats rfps={all} />
      </header>
      <div className="grid gap-y-10 pt-8 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_18.75rem] lg:gap-x-8 xl:gap-x-14">
        <section aria-label="RFP listing" className="min-w-0">
          <RfpListFilters filters={filters} hasDrafts={all.some(rfp => rfp.status === "Draft")} />
          <p className="mt-5 mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft" aria-live="polite">
            Showing {count} {count === 1 ? "RFP" : "RFPs"}
          </p>
          <div className="border-t border-rule">
            {rows.map((rfp, i) => <RfpRow key={rfp.id} rfp={rfp} replies={counts[rfp.slug] ?? 0} index={start + i} />)}
            {count === 0 && <p className="py-8 font-display italic text-ink-soft">
              {all.length === 0 ? "No RFPs have been published yet." : <>No RFPs match these filters. <Link href="/rfps" scroll={false} className="inline-flex min-h-11 items-center link-underline">Clear filters</Link></>}
            </p>}
          </div>
          <RfpPagination page={page} total={totalPages} filters={filters} />
        </section>
        <aside aria-label="About RFPs" className="min-w-0 space-y-10">
          <section className="border border-ink p-5 sm:p-7">
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-accent-deep">Have a design?</div>
            <h2 className="headline mt-3 text-[1.625rem]">Propose an RFP</h2>
            <p className="mt-3 text-[15px] leading-[1.6] text-ink-soft">Describe the design using the template and <a className="link-underline" href="mailto:research@giksn.com?subject=RFP%20draft">email it to the lab</a>. An editor reviews it for publication here.</p>
            <a href="/rfp-template.md" className="mt-5 flex min-h-12 items-center justify-center bg-accent-deep px-3 text-center font-mono text-[12px] uppercase tracking-[0.14em] !text-white hover:bg-ink">Read the template →</a>
          </section>
          <section>
            <h2 className="kicker">How an RFP moves</h2>
            <ol className="mt-4 divide-y divide-rule border-y border-rule">{processSteps.map(([title, copy], i) =>
              <li key={title} className="grid grid-cols-[2.25rem_minmax(0,1fr)] py-3.5">
                <span className="font-mono text-[11px] text-accent-deep">{String(i + 1).padStart(2, "0")}</span>
                <div><h3 className="font-medium">{title}</h3><p className="mt-1 text-[14px] leading-[1.5] text-ink-soft">{copy}</p></div>
              </li>)}</ol>
          </section>
          <section>
            <h2 className="kicker">Projects</h2>
            <ul className="mt-4 divide-y divide-rule border-y border-rule">{RFP_PROJECTS.map((project) =>
              <li key={project.project}><Link href={"/rfps?project=" + project.project} className="flex min-h-12 items-center gap-3 hover:text-accent-deep">
                <span className="font-mono text-[11px] tracking-[0.14em] text-accent-deep">{project.prefix}</span>
                {project.label}
                <span className="ml-auto font-mono text-[11px] text-ink-soft">{String(all.filter((r) => r.project === project.project).length).padStart(2, "0")}</span>
              </Link></li>)}</ul>
          </section>
        </aside>
      </div>
    </main>
    <Footer />
  </>;
}
