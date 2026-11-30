"use client";

import dynamic from "next/dynamic";
import { useState, type FormEvent, type ReactNode } from "react";
import type { AdminRfp } from "@/db/rfps";
import { PreviewTabs } from "@/components/BodyPreview";
import { RFP_PROJECTS, RFP_STATUSES, type RfpProject, type RfpStatus } from "@/lib/rfps/types";

const PreviewBody = dynamic(() => import("@/components/rfps/RfpBody").then((m) => m.RfpBody));
const field = "block w-full min-w-0 bg-paper border border-rule focus:border-accent outline-none p-3 text-[14px] disabled:bg-tint disabled:text-ink-soft";
const action = "border px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] disabled:opacity-50";
const neutral = action + " border-rule hover:bg-tint";
const primary = action + " border-accent bg-accent !text-white hover:bg-accent-deep";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0"><span className="kicker block mb-2">{label}</span>{children}</label>;
}

function splitSource(source: string) {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const bodyAt = lines.findIndex((line) => /^##\s/.test(line));
  const metadata = lines.slice(1, bodyAt < 0 ? undefined : bodyAt);
  const extraFields = metadata.filter((line) => /^[-*]\s+[^:]+:/.test(line) &&
    !/^[-*]\s+(?:status|author|created|updated|area|opens|closes|est\. build|skills|decision|depends on|starter)\s*:/i.test(line));
  return { body: bodyAt < 0 ? "" : lines.slice(bodyAt).join("\n"), extraFields };
}

function titleSlug(title: string) {
  return title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100).replace(/-$/, "");
}

function responseError(data: {error?: string; issues?: { path?: (string | number)[]; message?: string }[]}, status: number) {
  const issues = data.issues?.map((issue) => [issue.path?.join("."), issue.message].filter(Boolean).join(" · "));
  return issues?.join("\n") || data.error || "Could not save the RFP (HTTP " + status + ").";
}

export function RfpEditor({ catalogue, record, onSaved, onClose, onUnauthorized }: {
  catalogue: AdminRfp[];
  record?: AdminRfp;
  onSaved: (rfp: AdminRfp) => void;
  onClose: () => void;
  onUnauthorized: () => void;
}) {
  const [project, setProject] = useState<RfpProject["project"]>(record?.project ?? "thinkgraph");
  const [numberInput, setNumber] = useState<string | null>(record?.number ?? null);
  const [suffixInput, setSuffix] = useState<string | null>(record?.filename.slice(5, -3) ?? null);
  const [title, setTitle] = useState(record?.title ?? "");
  const [status, setStatus] = useState<RfpStatus>(record?.status ?? "Draft");
  const [author, setAuthor] = useState(record?.author ?? "");
  const [created, setCreated] = useState(record?.created ?? (record ? "" : new Date().toLocaleDateString("en-CA")));
  const [updated, setUpdated] = useState(record?.updated ?? "");
  const [area, setArea] = useState(record?.area ?? "");
  const [opens, setOpens] = useState(record?.opens ?? "");
  const [closes, setCloses] = useState(record?.closes ?? "");
  const [estimate, setEstimate] = useState(record?.estBuild ?? "");
  const [skills, setSkills] = useState(record?.skills.join(", ") ?? "");
  const [decision, setDecision] = useState(record?.decision ?? "");
  const [deps, setDeps] = useState<string[]>(record?.dependsOn ?? []);
  const [starter, setStarter] = useState(record?.starter ?? false);
  const [source] = useState(() => splitSource(record?.markdown ?? ""));
  const [body, setBody] = useState(record ? source.body : "## Summary\n\n");
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const peers = catalogue.filter((item) => item.project === project && item.slug !== record?.slug);
  const suggested = String(peers.reduce((max, item) => Math.max(max, Number(item.number)), 0) + 1).padStart(4, "0");
  const number = numberInput ?? suggested;
  const suffix = suffixInput ?? titleSlug(title);
  const slug = record?.slug ?? (project + "-" + number);
  const listed = Boolean(record?.listed);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const publish = button ? button.value === "publish" : listed;
    setError("");
    if (body.trim() && !/^##\s/.test(body.trimStart())) {
      setError("Start the Markdown body with a section heading, such as ## Summary.");
      return;
    }
    const meta = ["# RFP " + number + ": " + title.trim(), "", "- Status: " + status];
    if (author.trim()) meta.push("- Author: " + author.trim());
    if (created) meta.push("- Created: " + created);
    if (updated) meta.push("- Updated: " + updated);
    for (const [label, value] of [["Area", area], ["Opens", opens], ["Closes", closes], ["Est. build", estimate], ["Skills", skills]]) {
      if (value.trim()) meta.push("- " + label + ": " + value.trim());
    }
    if (decision.trim()) meta.push("- Decision: " + decision.trim());
    if (deps.length) meta.push("- Depends on: " + deps.join(", "));
    if (starter && status === "Draft") meta.push("- Starter: yes");
    const markdown = [...meta, ...source.extraFields, "", body.trim(), ""].join("\n");
    try {
      setSaving(true);
      const response = await fetch(record ? "/api/admin/rfps/" + encodeURIComponent(record.slug) : "/api/admin/rfps", {
        method: record ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record
          ? { markdown, listed: publish, revision: record.revision }
          : { markdown, listed: publish, project, filename: number + "-" + suffix + ".md" }),
      });
      if (response.status === 401) return onUnauthorized();
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(responseError(data, response.status));
      if (!data.rfp) throw new Error("The server did not return the saved RFP.");
      onSaved(data.rfp);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the RFP.");
    } finally {
      setSaving(false);
    }
  }

  return <form onSubmit={save} aria-label={record ? "Edit RFP" : "Create RFP"}>
    <fieldset className="min-w-0 space-y-5" disabled={saving}>
      <Field label="Title">
        <input required className={field} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Project">
          <select disabled={Boolean(record)} className={field} value={project} onChange={(e) => {
            setProject(e.target.value as RfpProject["project"]);
            setNumber(null);
            setDeps([]);
          }}>{RFP_PROJECTS.map((p) => <option key={p.project} value={p.project}>{p.label}</option>)}</select>
        </Field>
        <Field label="RFP number">
          <input disabled={Boolean(record)} required inputMode="numeric" pattern="[0-9]{4}" maxLength={4}
            title="Enter four digits, for example 0001." className={field} value={number} onChange={(e) => setNumber(e.target.value)} />
        </Field>
        <Field label="URL slug">
          <input disabled={Boolean(record)} required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100}
            title="Use lowercase letters, digits and single hyphens." className={field} value={suffix} onChange={(e) => setSuffix(e.target.value)} />
        </Field>
      </div>
      <p className="font-mono text-xs text-ink-soft wrap-anywhere">{record ? "Permanent address" : "Reference link"} · /rfps/{slug}</p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Status">
          <select value={status} className={field} onChange={(e) => {
            setStatus(e.target.value as RfpStatus);
            if (e.target.value !== "Draft") setStarter(false);
          }}>{RFP_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        </Field>
        <Field label="Author"><input className={field} value={author} onChange={(e) => setAuthor(e.target.value)} /></Field>
        <Field label="Created"><input className={field} type="date" value={created} onChange={(e) => setCreated(e.target.value)} /></Field>
        <Field label="Updated"><input className={field} type="date" min={created || undefined} value={updated} onChange={(e) => setUpdated(e.target.value)} /></Field>
      </div>
      <label className="inline-flex items-center gap-2 text-sm">
        <input type="checkbox" className="accent-[var(--accent)]" disabled={status !== "Draft"} checked={starter} onChange={(e) => setStarter(e.target.checked)} />
        Starter draft
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Area"><input className={field} value={area} onChange={e => setArea(e.target.value)} /></Field>
        <Field label="Estimated build time"><input className={field} value={estimate} onChange={e => setEstimate(e.target.value)} /></Field>
        <Field label="Proposals open"><input type="date" className={field} value={opens} onChange={e => setOpens(e.target.value)} /></Field>
        <Field label="Proposals close"><input type="date" min={opens || undefined} className={field} value={closes} onChange={e => setCloses(e.target.value)} /></Field>
      </div>
      <Field label="Skills (comma separated)"><input className={field} value={skills} onChange={e => setSkills(e.target.value)} /></Field>
      <Field label="Decision"><input className={field} value={decision} onChange={(e) => setDecision(e.target.value)} /></Field>
      <fieldset className="min-w-0">
        <legend className="kicker mb-2">Depends on</legend>
        {peers.length === 0 && <p className="text-sm text-ink-soft">No other RFPs in this project.</p>}
        <div className="grid gap-2 sm:grid-cols-2">{peers.map((p) => <label key={p.id} className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={deps.includes(p.id)}
            onChange={(e) => setDeps(e.target.checked ? [...deps, p.id] : deps.filter((id) => id !== p.id))} />
          <span className="wrap-anywhere">{p.id} · {p.title}{p.listed ? "" : " (private)"}</span>
        </label>)}</div>
      </fieldset>

      <div>
        <label htmlFor="rfp-editor-body" className="kicker block mb-3">Markdown body</label>
        <PreviewTabs mode={mode} onChange={setMode} />
        {mode === "write" ? <textarea id="rfp-editor-body" value={body} onChange={(e) => setBody(e.target.value)}
          rows={15} className={field + " resize-y font-mono leading-relaxed"} /> : (
          <div className="border border-rule p-4 sm:p-6">
            {body.trim() ? <div className="grid grid-cols-12 gap-y-4 lg:gap-x-6"><PreviewBody body={body} /></div>
              : <p className="font-display italic text-ink-soft">Nothing to preview yet.</p>}
          </div>
        )}
        <p className="mt-2 text-xs text-ink-soft">The first paragraph under ## Summary appears on the public listing.</p>
      </div>
      {error && <p role="alert" className="whitespace-pre-line border border-accent/60 bg-accent-wash p-3 text-sm wrap-anywhere">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" value={listed ? "publish" : "private"} className={primary}>
          {saving ? "Saving…" : listed ? "Save changes" : "Save privately"}
        </button>
        <button type="submit" value={listed ? "private" : "publish"} className={neutral}>{listed ? "Unpublish" : "Publish RFP"}</button>
        <button type="button" onClick={onClose} className={neutral}>Close</button>
      </div>
    </fieldset>
  </form>;
}
