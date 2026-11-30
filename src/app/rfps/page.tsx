import type { Metadata } from "next";
import Link from "next/link";
import { CategoryNav } from "@/components/CategoryNav";
import { FilterRow, filterChipClass } from "@/components/FilterRow";
import { Footer } from "@/components/Footer";
import { Masthead } from "@/components/Masthead";
import { RfpRow } from "@/components/rfps/RfpRow";
import { getRfpReplyCounts } from "@/db/queries";
import { getRfps } from "@/lib/rfps";
import { RFP_PROJECTS, RFP_STATUSES } from "@/lib/rfps/types";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "Requests for Proposals · GIKSN Research",
  description: "Read and discuss public designs for ThinkGraph and the inference engine.",
  alternates: { canonical: "/rfps" },
};

const sorts = [
  { value: "number", label: "Number" },
  { value: "updated", label: "Recently updated" },
  { value: "newest", label: "Newest" },
];
type Filter = "project" | "status" | "sort";
type Query = Partial<Record<Filter, string | string[]>>;

export default async function RfpsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const all = getRfps();
  const [query, counts] = await Promise.all([searchParams, getRfpReplyCounts()]);
  const project = RFP_PROJECTS.find((p) => p.project === query.project)?.project ?? "";
  const statuses = RFP_STATUSES.map((status) => ({ value: status.toLowerCase().replaceAll(" ", "-"), label: status }));
  const status = statuses.find((s) => s.value === query.status);
  const sort = sorts.find((s) => s.value === query.sort)?.value ?? "number";
  const list = all.filter((rfp) => (!project || project === rfp.project) && (!status || status.label === rfp.status));
  list.sort((a, b) => {
    const field = sort === "newest" ? "created" : "updated";
    const byDate = sort === "number" ? 0 : (b[field] ?? "").localeCompare(a[field] ?? "");
    return byDate || a.number.localeCompare(b.number) || a.project.localeCompare(b.project);
  });

  function filters(key: Filter, options: { value: string; label: string }[]) {
    const selected = { project, status: status?.value ?? "", sort };
    return options.map((option) => {
      const next = { ...selected, [key]: option.value };
      const params = new URLSearchParams();
      if (next.project) params.set("project", next.project);
      if (next.status) params.set("status", next.status);
      if (next.sort !== "number") params.set("sort", next.sort);
      const href = params.size ? `/rfps?${params}` : "/rfps";
      const active = selected[key] === option.value;
      return (
        <Link key={option.value} href={href} scroll={false} prefetch={false} aria-current={active ? "true" : undefined} className={filterChipClass(active)}>
          {option.label}
        </Link>
      );
    });
  }

  return (
    <>
      <Masthead />
      <CategoryNav active="RFPS" />
      <main className="w-full mx-auto max-w-360 px-4 sm:px-6 lg:px-10 pt-8 sm:pt-12 pb-12 sm:pb-16">
        <header className="grid grid-cols-12 gap-6 md:gap-10 items-end pb-8 sm:pb-10 border-b border-rule">
          <div className="col-span-12 md:col-span-8 min-w-0">
            <div className="kicker mb-3">Requests for Proposals</div>
            <h1 className="headline text-[clamp(2rem,5.4vw,4rem)]">Designs before <span className="text-accent">code</span>.</h1>
            <p className="mt-5 sm:mt-7 max-w-[60ch] text-[15px] sm:text-[18px] leading-[1.55] text-ink-soft font-display italic">
              Every major component of the Open Build AI stack starts here as a public design. Read them, argue with them and propose your own. Comments are welcome on any RFP. Decisions stay with each design.
            </p>
          </div>
          <dl className="col-span-12 md:col-span-4 min-w-0 space-y-3 md:border-l md:border-rule md:pl-8 font-mono text-[12px] uppercase tracking-[0.12em]">
            {[
              ["Total RFPs", all.length],
              ["In final comment period", all.filter((r) => r.status === "Final comment period").length],
              ["Accepted", all.filter((r) => r.status === "Accepted").length],
            ].map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3">
                <dt className="text-ink-soft">{label}</dt><dd className="tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </header>

        <section aria-label="RFP listing" className="pt-6 sm:pt-10">
          <div className="border border-rule mb-6 sm:mb-8">
            <FilterRow label="Project">{filters("project", [{ value: "", label: "All" }, ...RFP_PROJECTS.map((p) => ({ value: p.project, label: p.label }))])}</FilterRow>
            <FilterRow label="Status">{filters("status", [{ value: "", label: "All" }, ...statuses])}</FilterRow>
            <FilterRow label="Sort by">{filters("sort", sorts)}</FilterRow>
          </div>
          <p className="mb-4 sm:mb-5 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft" aria-live="polite">
            Showing <span className="text-ink tabular-nums">{list.length}</span> {list.length === 1 ? "RFP" : "RFPs"}
          </p>
          {list.map((rfp) => <RfpRow key={rfp.id} rfp={rfp} replies={counts[rfp.slug] ?? 0} />)}
          {list.length === 0 && (
            <div className="py-8 border-t border-rule font-display italic text-ink-soft">
              {all.length === 0 ? "No RFPs have been published yet." : <>No RFPs match these filters. <Link href="/rfps" scroll={false} className="link-underline">Clear filters</Link></>}
            </div>
          )}
        </section>

        <section className="mt-10 sm:mt-14 border border-rule p-5 sm:p-8">
          <h2 className="headline text-[1.5rem] sm:text-[2rem]">Propose an RFP</h2>
          <p className="mt-3 max-w-[60ch] text-[15px] sm:text-[16px] leading-[1.65] text-ink-soft">
            Have a design idea for ThinkGraph or the inference engine? Email the lab with the problem, your proposed design and how you would test it.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {RFP_PROJECTS.map((p) => (
              <a key={p.project} href={`mailto:research@giksn.com?subject=${encodeURIComponent(`RFP proposal: ${p.label}`)}`} className="border border-rule px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] hover:border-accent hover:text-accent-deep">
                Propose for {p.label} →
              </a>
            ))}
            <Link href="/about#rfps" className="font-mono text-[11px] uppercase tracking-[0.14em] link-underline">About the process →</Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
