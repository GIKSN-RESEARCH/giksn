import { and, count, desc, eq, or, sql } from "drizzle-orm";
import { cache } from "react";
import { parseRfp, rfpSlug } from "../lib/rfps/parse";
import { legacyRfpKeys } from "../lib/rfps/legacy";
import { proposalWindowState, RFP_PROJECTS, type ProposalState, type RfpProposal, type Rfp, type RfpProject } from "../lib/rfps/types";
import { db } from "./index";
import { rfps, rfpProposals } from "./schema";

export type AdminRfp = Rfp & {
  filename: string;
  markdown: string;
  listed: boolean;
  revision: number;
};

type CreateRfpInput = {
  project: RfpProject["project"];
  filename: string;
  markdown: string;
  listed: boolean;
};

type UpdateRfpInput = { markdown?: string; listed?: boolean; revision: number };
type StoredRfp = typeof rfps.$inferSelect;

export class RfpWriteError extends Error {
  constructor(message: string, public readonly status: 400 | 404 | 409) {
    super(message);
  }
}

export function readProposal(row: Pick<StoredRfp, "project" | "filename" | "markdown">): Rfp {
  const project = RFP_PROJECTS.find(p => p.project === row.project);
  if (!project) throw new RfpWriteError("Unknown RFP project.", 400);
  try {
    return parseRfp(project, row.filename, row.markdown);
  } catch (err) {
    throw new RfpWriteError(err instanceof Error ? err.message : "Invalid RFP document.", 400);
  }
}

function readAdminProposal(row: StoredRfp): AdminRfp {
  const { filename, markdown, listed, revision } = row;
  const parsed = readProposal(row);
  return { ...parsed, slug: row.publicSlug, history: row.history, decisionDate: row.decisionDate,
    updated: row.history[0]?.date ?? parsed.updated, filename, markdown, listed, revision };
}

function byNumber(a: Rfp, b: Rfp) {
  return a.number.localeCompare(b.number) || a.id.localeCompare(b.id);
}

function proposalCounts() {
  return db.select({ key: rfpProposals.rfpSlug, total: count() }).from(rfpProposals).groupBy(rfpProposals.rfpSlug);
}

function enrichCatalogue<T extends Rfp>(entries: T[], totals: {key: string; total: number}[]): T[] {
  const counts = new Map(totals.map(r => [r.key, r.total]));
  const dependents = new Map<string, string[]>();
  for (const entry of entries) for (const ref of entry.dependsOn) {
    const group = dependents.get(ref) ?? [];
    group.push(entry.id);
    dependents.set(ref, group);
  }
  return entries.map(entry => ({ ...entry, proposalCount: counts.get(entry.storageSlug) ?? 0,
    unblocks: dependents.get(entry.id) ?? [] })).sort(byNumber);
}

export const getRfps = cache(async (): Promise<Rfp[]> => {
  const [rows, counts] = await Promise.all([db.select().from(rfps).where(eq(rfps.listed, true)), proposalCounts()]);
  return enrichCatalogue(rows.map(row => {
    const parsed = readProposal(row);
    return { ...parsed, slug: row.publicSlug, history: row.history, decisionDate: row.decisionDate,
      updated: row.history[0]?.date ?? parsed.updated };
  }), counts);
});

function matchesSlug(entry: Rfp, slug: string) {
  return entry.slug === slug || entry.storageSlug === slug || entry.project + "-" + entry.number === slug;
}

export const getRfp = cache(async (slug: string): Promise<Rfp | undefined> => {
  const rfp = (await getRfps()).find(entry => matchesSlug(entry, slug));
  if (!rfp) return undefined;
  return { ...rfp, proposals: await readOffers(rfp.storageSlug) };
});

export async function listAdminRfps(): Promise<AdminRfp[]> {
  const [rows, counts] = await Promise.all([db.select().from(rfps), proposalCounts()]);
  return enrichCatalogue(rows.map(readAdminProposal), counts);
}

// Dependencies span rows and can change at the same time in separate editors.
// Serialize the small number of editor writes while allowing public reads.
async function catalogueForEdit(tx: Pick<typeof db, "execute" | "select">): Promise<AdminRfp[]> {
  await tx.execute(sql`lock table ${rfps} in share row exclusive mode`);
  return (await tx.select().from(rfps)).map(readAdminProposal);
}

function validateCatalogue(all: AdminRfp[]) {
  const byId = new Map(all.map(entry => [entry.id, entry]));
  const complete = new Set<string>();
  const visiting = new Set<string>();
  function visit(entry: AdminRfp) {
    if (complete.has(entry.id)) return;
    if (visiting.has(entry.id)) throw new RfpWriteError("Circular dependency at " + entry.id + ".", 400);
    visiting.add(entry.id);
    for (const id of entry.dependsOn) {
      const target = byId.get(id);
      if (!target) throw new RfpWriteError(entry.id + " refers to missing dependency " + id + ".", 400);
      if (entry.listed && !target.listed) {
        throw new RfpWriteError(entry.id + " is public and depends on " + id + ". Both must be published.", 409);
      }
      visit(target);
    }
    visiting.delete(entry.id);
    complete.add(entry.id);
  }
  all.forEach(visit);
}

function requirePublicSummary(entry: AdminRfp) {
  if (entry.listed && !entry.summary) throw new RfpWriteError("Add a Summary paragraph before publishing.", 400);
}

export async function createRfp(input: CreateRfpInput): Promise<AdminRfp> {
  const proposal = readProposal(input);
  const entry = { ...input, ...proposal, revision: 1 };
  requirePublicSummary(entry);
  return db.transaction(async tx => {
    const all = await catalogueForEdit(tx);
    if (all.some(existing => existing.id === entry.id)) {
      throw new RfpWriteError("Reference " + entry.id + " is already in use.", 409);
    }
    const project = RFP_PROJECTS.find(item => item.project === input.project)!;
    const occupied = new Set([...all.map(item => item.slug), ...legacyRfpKeys.keys()]);
    entry.slug = rfpSlug(project, input.filename, occupied);
    validateCatalogue([...all, entry]);
    const date = new Date().toISOString().slice(0, 10);
    entry.history = input.listed ? [{ date, message: "Published the RFP" }] : [];
    entry.decisionDate = ["Accepted", "Closed"].includes(entry.status) ? date : null;
    await tx.insert(rfps).values({ ...input, slug: entry.storageSlug, publicSlug: entry.slug,
      history: entry.history, decisionDate: entry.decisionDate });
    return entry;
  });
}

export async function updateRfp(slug: string, input: UpdateRfpInput): Promise<AdminRfp> {
  if (input.markdown === undefined && input.listed === undefined) throw new RfpWriteError("No changes supplied.", 400);
  return db.transaction(async tx => {
    const all = await catalogueForEdit(tx);
    const index = all.findIndex(entry => matchesSlug(entry, slug));
    if (index < 0) throw new RfpWriteError("RFP not found.", 404);
    const existing = all[index];
    if (existing.revision !== input.revision) {
      throw new RfpWriteError("This RFP has changed. Reload the latest revision before saving.", 409);
    }
    const markdown = input.markdown ?? existing.markdown;
    const listed = input.listed ?? existing.listed;
    const revision = existing.revision + 1;
    const proposal = readProposal({ project: existing.project, filename: existing.filename, markdown });
    const date = new Date().toISOString().slice(0, 10);
    const message = !existing.listed ? "Published the RFP" : existing.status !== proposal.status
      ? "Changed status to " + proposal.status : "Revised the RFP";
    const history = listed && (!existing.listed || markdown !== existing.markdown)
      ? [{ date, message }, ...existing.history].slice(0, 5) : existing.history;
    const decisionDate = ["Accepted", "Closed"].includes(proposal.status)
      ? (existing.status === proposal.status ? existing.decisionDate : date) : null;
    const entry = { ...proposal, slug: existing.slug, filename: existing.filename, markdown, listed, revision,
      updated: history[0]?.date ?? proposal.updated, decisionDate, history };
    requirePublicSummary(entry);
    all[index] = entry;
    validateCatalogue(all);
    await tx.update(rfps).set({ listed, markdown, revision, history, decisionDate }).where(eq(rfps.slug, existing.storageSlug));
    return entry;
  });
}

type OfferInput = Pick<RfpProposal, "title" | "author" | "availability" | "scope" | "approach" | "milestones" | "verification">;

async function readOffers(storageSlug: string): Promise<RfpProposal[]> {
  const rows = await db.select().from(rfpProposals).where(eq(rfpProposals.rfpSlug, storageSlug))
    .orderBy(desc(rfpProposals.createdAt), desc(rfpProposals.id));
  // Thread counts (including these proposal anchors) come from the detail page's grouped comment query.
  return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString(), replies: 0 }));
}

export async function listOffersForReview(slug: string) {
  const [row] = await db.select({ key: rfps.slug }).from(rfps).where(eq(rfps.publicSlug, slug));
  if (!row) throw new RfpWriteError("RFP not found.", 404);
  return readOffers(row.key);
}

export async function submitOffer(slug: string, input: OfferInput) {
  return db.transaction(async tx => {
    const [row] = await tx.select().from(rfps)
      .where(and(or(eq(rfps.publicSlug, slug), eq(rfps.slug, slug)), eq(rfps.listed, true))).for("share");
    if (!row) throw new RfpWriteError("RFP not found.", 404);
    if (proposalWindowState(readProposal(row)) !== "open") throw new RfpWriteError("This RFP is not accepting proposals.", 409);
    const [offer] = await tx.insert(rfpProposals).values({ ...input, rfpSlug: row.slug })
      .returning({ id: rfpProposals.id });
    return offer;
  });
}

export async function reviewOffer(slug: string, id: string, state: ProposalState, previousState: ProposalState) {
  const [row] = await db.select({ key: rfps.slug }).from(rfps).where(eq(rfps.publicSlug, slug));
  if (!row) throw new RfpWriteError("RFP not found.", 404);
  const [saved] = await db.update(rfpProposals).set({ state })
    .where(and(eq(rfpProposals.id, id), eq(rfpProposals.rfpSlug, row.key), eq(rfpProposals.state, previousState)))
    .returning({ id: rfpProposals.id, state: rfpProposals.state });
  if (!saved) throw new RfpWriteError("This proposal has changed. Refresh the list before reviewing it.", 409);
  return saved;
}
