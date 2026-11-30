"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { AdminRfp } from "@/db/rfps";
import { ProposalReview } from "./ProposalReview";
import { RfpEditor } from "./RfpEditor";

const button = "border border-rule px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] hover:bg-tint transition-colors disabled:opacity-50";

export function RfpsAdmin({ onFlash, onUnauthorized }: {
  onFlash: (message: string) => void;
  onUnauthorized: () => void;
}) {
  const [items, setItems] = useState<AdminRfp[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch("/api/admin/rfps", { cache: "no-store", signal: controller.signal });
      if (response.status === 401) return onUnauthorized();
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load RFPs.");
      if (!controller.signal.aborted) setItems(data.rfps);
    }
    load().catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not load RFPs.");
    });
    return () => controller.abort();
  }, [reload, onUnauthorized]);

  function saved(rfp: AdminRfp) {
    setItems((current) => {
      const entries = current ?? [];
      const previous = entries.find(entry => entry.slug === rfp.slug);
      const existing = entries.filter(entry => entry.slug !== rfp.slug);
      return [...existing, { ...rfp, proposalCount: previous?.proposalCount ?? 0 }].sort((a, b) => a.id.localeCompare(b.id));
    });
    setOpen(rfp.slug);
    onFlash(rfp.id + (rfp.listed ? " published" : " saved privately"));
  }

  return <section className="space-y-4" aria-label="Manage RFPs">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <h2 className="font-display font-semibold text-[1.4rem] tracking-[-0.02em]">Requests for Proposals</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => {
          setError("");
          setReload((n) => n + 1);
        }}>Refresh</button>
        <button type="button" disabled={!items} onClick={() => setOpen(open === "new" ? null : "new")}
          className="bg-accent !text-white px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] hover:bg-accent-deep disabled:opacity-50">
          {open === "new" ? "Cancel" : "Add RFP"}
        </button>
      </div>
    </header>
    {error && <p role="alert" className="border border-accent/60 bg-accent-wash p-3 text-sm">{error}</p>}
    {items === null && !error && <p className="font-display italic text-ink-soft py-6">Loading…</p>}
    {open === "new" && items && <div className="border border-rule p-4 sm:p-5">
      <RfpEditor catalogue={items} onSaved={saved} onUnauthorized={onUnauthorized} onClose={() => setOpen(null)} />
    </div>}
    {items?.length === 0 && open !== "new" && <p className="font-display italic text-ink-soft py-6">No RFPs yet.</p>}
    {items && items.length > 0 && <ul className="divide-y divide-rule border border-rule">
      {items.map((item) => <li key={item.slug}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 px-4 hover:bg-tint/60">
          <button type="button" aria-expanded={open === item.slug} onClick={() => setOpen(open === item.slug ? null : item.slug)}
            className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1 py-3 text-left">
            <span aria-hidden="true" className="font-mono text-ink-faint">{open === item.slug ? "−" : "+"}</span>
            <span className="font-mono text-[11px] text-accent-deep">{item.id}</span>
            <span className="font-display font-medium wrap-anywhere">{item.title}</span>
            {item.proposalCount > 0 && <span className="kicker text-accent-deep">{item.proposalCount} build {item.proposalCount === 1 ? "proposal" : "proposals"}</span>}
            <span className="kicker">{item.listed ? "Published" : "Private"} · {item.status}{item.starter ? " · Starter" : ""}</span>
          </button>
          {item.listed && <Link href={"/rfps/" + item.slug} className="link-underline text-sm">View RFP</Link>}
        </div>
        {open === item.slug && <div className="border-t border-rule-soft p-4 sm:p-5">
          <ProposalReview key={reload} slug={item.slug} onUnauthorized={onUnauthorized} />
          <RfpEditor key={item.revision} record={item} catalogue={items} onSaved={saved}
            onUnauthorized={onUnauthorized} onClose={() => setOpen(null)} />
        </div>}
      </li>)}
    </ul>}
  </section>;
}
