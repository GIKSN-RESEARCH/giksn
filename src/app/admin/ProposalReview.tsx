"use client";

import { useEffect, useState } from "react";
import { PROPOSAL_STATES, type ProposalState, type RfpProposal } from "@/lib/rfps/types";

export function ProposalReview({ slug, onUnauthorized }: { slug: string; onUnauthorized: () => void }) {
  const [offers, setOffers] = useState<RfpProposal[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [refresh, setRefresh] = useState(0);
  const endpoint = "/api/admin/rfps/" + encodeURIComponent(slug) + "/proposals";
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
      if (response.status === 401) return onUnauthorized();
      if (!response.ok) throw new Error("Could not load build proposals.");
      const data = await response.json();
      if (!controller.signal.aborted) setOffers(data.proposals);
    }
    read().catch(err => { if (!controller.signal.aborted) setMessage(err.message); });
    return () => controller.abort();
  }, [endpoint, onUnauthorized, refresh]);

  async function review(offer: RfpProposal, state: ProposalState) {
    setBusy(offer.id);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: offer.id, previousState: offer.state, state }),
      });
      if (response.status === 401) return onUnauthorized();
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not update the review.");
      setOffers(current => current.map(row => row.id === offer.id ? { ...row, state } : row));
      setMessage("Review saved.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not update the review.");
      setRefresh(n => n + 1);
    } finally { setBusy(""); }
  }

  return <section className="mb-7 border-b border-rule pb-5" aria-label="Review build proposals">
    <h3 className="font-display text-xl font-semibold">Build proposals</h3>
    {offers.length === 0 && <p className="mt-2 text-sm text-ink-soft">No proposals to review.</p>}
    {offers.map(offer => <details key={offer.id} className="mt-2 border-y border-rule-soft">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold wrap-anywhere">{offer.title} · {offer.author} · {offer.state}</summary>
      <dl className="space-y-3 py-3 text-sm wrap-anywhere">
        {([["Availability",offer.availability],["Scope",offer.scope],["Approach",offer.approach],["Milestones",offer.milestones],["Verification",offer.verification]]).map(([key,value]) =>
          <div key={key}><dt className="kicker">{key}</dt><dd className="mt-1 whitespace-pre-line">{value}</dd></div>)}
      </dl>
      <label className="block pb-4"><span className="kicker block mb-1">Review status</span>
        <select className="min-h-11 border border-rule bg-paper px-3" disabled={!!busy}
          value={offer.state} onChange={e => review(offer, e.target.value as ProposalState)}>
          {PROPOSAL_STATES.map(state => <option key={state}>{state}</option>)}
        </select>
      </label>
    </details>)}
    <p role="status" className="text-sm text-accent-deep">{message}</p>
  </section>;
}
