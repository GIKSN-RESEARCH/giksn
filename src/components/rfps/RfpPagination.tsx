import Link from "next/link";
import { RFP_PAGE_SIZE, listingHref, paginationRange, type RfpFilters } from "@/lib/rfps/listing";

export function RfpPagination({ page, total, filters }: { page: number; total: number; filters: RfpFilters }) {
  if (total <= 1) return null;
  const control = "inline-flex min-h-11 items-center border px-2 sm:px-3 font-mono text-[11px] uppercase tracking-[0.12em]";
  function neighbor(label: string, target: number) {
    return target < 1 || target > total
      ? <button type="button" disabled aria-disabled="true" className={control + " border-rule text-ink-soft"}>{label}</button>
      : <Link href={listingHref(filters, target)} className={control + " border-ink hover:bg-tint"}>{label}</Link>;
  }
  return <nav aria-label="RFP pages" className="mt-8">
    <div className="flex flex-wrap items-center justify-between gap-1">
      {neighbor("← Previous", page - 1)}
      <span className="font-mono text-xs tabular-nums sm:hidden">{page} / {total}</span>
      <div className="hidden items-center justify-center gap-1 sm:flex">
        {paginationRange(page, total).map((n, index) => n === "…"
          ? <span key={"gap-" + index} aria-hidden="true" className="px-1">…</span>
          : <Link key={n} href={listingHref(filters, n)} aria-label={"Page " + n} aria-current={n === page ? "page" : undefined}
              className={"inline-flex size-11 items-center justify-center border font-mono text-xs tabular-nums " +
                (n === page ? "bg-ink border-ink !text-white" : "border-rule hover:border-ink")}>{n}</Link>)}
      </div>
      {neighbor("Next →", page + 1)}
    </div>
    <p className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">Page {page} of {total} · {RFP_PAGE_SIZE} per page</p>
  </nav>;
}
