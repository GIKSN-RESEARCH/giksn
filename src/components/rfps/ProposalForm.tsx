"use client";

import { useEffect, useState, type FormEvent } from "react";

const fields = [
  ["title", "Proposal title"], ["author", "Your name or handle"], ["availability", "Past work and time available per week"],
  ["scope", "Scope"], ["approach", "Approach"], ["milestones", "Milestones"], ["verification", "Verification"],
] as const;

export function ProposalForm({ slug }: { slug: string }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmationHref, setConfirmationHref] = useState("");
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id.startsWith("proposal-")) return;
    const target = document.getElementById(id);
    target?.querySelector("summary")?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/rfps/${encodeURIComponent(slug)}/proposals`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
      if (!res.ok) {
        const failure = await res.json().catch(() => ({}));
        const detail = failure.issues?.map((issue: {path?: string[]; message?: string}) =>
          [issue.path?.join("."), issue.message].filter(Boolean).join(" · ")).join("\n");
        throw new Error(detail || failure.error || "Your proposal could not be submitted.");
      }
      const { proposal } = await res.json();
      const target = "#proposal-" + encodeURIComponent(proposal.id);
      setConfirmationHref(target);
      window.history.replaceState(window.history.state, "", target);
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your proposal could not be submitted.");
    } finally { setSaving(false); }
  }
  if (confirmationHref) return <p role="status" className="my-5 border-l-2 border-accent pl-3">Proposal received. <a className="link-underline" href={confirmationHref}>View your proposal ↓</a></p>;
  return <details className="mt-5">
    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center justify-center bg-accent-deep px-5 font-mono text-[11px] uppercase tracking-[0.14em] !text-paper hover:bg-ink">Start a proposal →</summary>
    <form onSubmit={submit} aria-label="Build proposal" className="mt-5 border border-rule p-4 sm:p-6">
      <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2" disabled={saving}>
        {fields.map(([key,label], i) => <label key={key} className={i > 1 ? "sm:col-span-2" : ""}>
          <span className="kicker mb-2 block !text-ink-soft">{label}</span>
          {i < 2 ? <input required name={key} maxLength={key === "title" ? 180 : 80} className="min-h-11 w-full border border-rule px-3" /> :
            <textarea required name={key} maxLength={key === "availability" ? 2000 : 5000} rows={3} className="block w-full resize-y border border-rule p-3" />}
        </label>)}
        <p className="text-sm text-ink-soft sm:col-span-2">Your proposal will appear on this page for public review.</p>
        {error && <p role="alert" className="whitespace-pre-line text-sm sm:col-span-2">{error}</p>}
        <button type="submit" className="min-h-11 justify-self-start bg-accent-deep px-5 font-mono text-[11px] uppercase tracking-[0.14em] !text-paper disabled:opacity-60">{saving ? "Sending…" : "Send proposal"}</button>
      </fieldset>
    </form>
  </details>;
}
