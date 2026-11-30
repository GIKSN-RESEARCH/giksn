"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { RFP_SORTS, listingHref, statusParam, type RfpFilters } from "@/lib/rfps/listing";
import { RFP_PROJECTS, RFP_STATUSES } from "@/lib/rfps/types";

export function RfpListFilters({ filters }: { filters: RfpFilters }) {
  const router = useRouter();
  const [selection, setSelection] = useOptimistic(filters);
  const [, startTransition] = useTransition();
  function choose(next: Partial<RfpFilters>) {
    const target = { ...selection, ...next };
    startTransition(() => {
      setSelection(target);
      router.push(listingHref(target), { scroll: false });
    });
  }
  const groups = [
    { key: "project", label: "Project", options: RFP_PROJECTS.map((p) => ({ label: p.label, value: p.project })) },
    { key: "status", label: "Status", options: RFP_STATUSES.map((s) => ({ label: s, value: statusParam(s) })) },
  ] as const;
  return <>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><div className="kicker">The list</div><h2 className="headline mt-2 text-[1.75rem] sm:text-[2rem]">All RFPs</h2></div>
      <label className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
        Sorted by
        <select aria-label="Sort RFPs" value={selection.sort} onChange={(e) => choose({ sort: e.target.value as RfpFilters["sort"] })}
          className="min-h-11 cursor-pointer border border-rule bg-paper px-2 font-mono text-[11px] uppercase tracking-[0.1em] text-ink focus:border-accent">
          {RFP_SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </label>
    </div>
    <div className="mt-6 space-y-3 border border-rule p-4 sm:p-5">
      {groups.map(({ key, label, options }) => <div key={key} role="group" aria-label={label} className="grid gap-2 sm:grid-cols-[5rem_minmax(0,1fr)] sm:gap-3">
        <span className="self-center font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">{label}</span>
        <div className="flex flex-wrap gap-2">
          {[{ label: "All", value: "" }, ...options].map((option) => <button key={option.value} type="button"
            aria-pressed={selection[key] === option.value} onClick={() => choose({ [key]: option.value })}
            className={"min-h-11 min-w-11 border px-3 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors " +
              (selection[key] === option.value ? "bg-accent-wash border-accent text-ink" : "bg-paper border-rule hover:border-accent hover:text-accent-deep")}>
            {option.label}
          </button>)}
        </div>
      </div>)}
    </div>
  </>;
}
