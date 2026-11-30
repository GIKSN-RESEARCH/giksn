import { and, eq, sql } from "drizzle-orm";
import { parseRfp } from "../lib/rfps/parse";
import { RFP_PROJECTS, type Rfp, type RfpProject } from "../lib/rfps/types";
import { db } from "./index";
import { rfps } from "./schema";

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

function readProposal(row: Pick<StoredRfp, "project" | "filename" | "markdown">): Rfp {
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
  return { ...readProposal(row), filename, markdown, listed, revision };
}

function byNumber(a: Rfp, b: Rfp) {
  return a.number.localeCompare(b.number) || a.id.localeCompare(b.id);
}

export async function getRfps(): Promise<Rfp[]> {
  const rows = await db.select().from(rfps).where(eq(rfps.listed, true));
  return rows.map(readProposal).sort(byNumber);
}

export async function getRfp(slug: string): Promise<Rfp | undefined> {
  const [row] = await db.select().from(rfps)
    .where(and(eq(rfps.slug, slug), eq(rfps.listed, true))).limit(1);
  return row && readProposal(row);
}

export async function listAdminRfps(): Promise<AdminRfp[]> {
  return (await db.select().from(rfps)).map(readAdminProposal).sort(byNumber);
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
    validateCatalogue([...all, entry]);
    await tx.insert(rfps).values({ ...input, slug: entry.slug });
    return entry;
  });
}

export async function updateRfp(slug: string, input: UpdateRfpInput): Promise<AdminRfp> {
  if (input.markdown === undefined && input.listed === undefined) throw new RfpWriteError("No changes supplied.", 400);
  return db.transaction(async tx => {
    const all = await catalogueForEdit(tx);
    const index = all.findIndex(entry => entry.slug === slug);
    if (index < 0) throw new RfpWriteError("RFP not found.", 404);
    const existing = all[index];
    if (existing.revision !== input.revision) {
      throw new RfpWriteError("This RFP has changed. Reload the latest revision before saving.", 409);
    }
    const markdown = input.markdown ?? existing.markdown;
    const listed = input.listed ?? existing.listed;
    const revision = existing.revision + 1;
    const proposal = readProposal({ project: existing.project, filename: existing.filename, markdown });
    const entry = { ...proposal, filename: existing.filename, markdown, listed, revision };
    requirePublicSummary(entry);
    all[index] = entry;
    validateCatalogue(all);
    await tx.update(rfps).set({ listed, markdown, revision }).where(eq(rfps.slug, slug));
    return entry;
  });
}
