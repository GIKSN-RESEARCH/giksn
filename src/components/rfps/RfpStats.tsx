import type { Rfp } from "@/lib/rfps/types";

export function RfpStats({ rfps }: { rfps: Pick<Rfp, "status" | "proposalCount">[] }) {
  const stats = [
    ["RFPs", rfps.length],
    ["Open", rfps.filter((r) => r.status === "Open for proposals").length],
    ["Accepted", rfps.filter((r) => r.status === "Accepted").length],
    ["Proposals", rfps.reduce((sum, r) => sum + r.proposalCount, 0)],
  ] as const;
  return <dl aria-label="RFP statistics" className="grid grid-cols-2 gap-px border border-rule bg-rule sm:grid-cols-4">
    {stats.map(([label, count]) => <div key={label} className="min-w-0 bg-paper px-3 py-4 sm:px-4">
      <dt className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">{label}</dt>
      <dd className={"mt-2 whitespace-nowrap font-display text-[2.125rem] leading-none tabular-nums " + (label === "Open" ? "text-accent-deep" : "text-ink")}>{count}</dd>
    </div>)}
  </dl>;
}
