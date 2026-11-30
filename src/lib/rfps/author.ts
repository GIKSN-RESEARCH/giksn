import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";

export type RfpAuthor = { handle: string; name?: string; x?: string };

export async function rfpAuthor(handle: string | null): Promise<RfpAuthor | null> {
  if (!handle) return null;
  const login = handle.toLowerCase();
  // This byline and X account are supplied together in the approved RFP design.
  if (login === "siddharthmanjul") return { handle, name: "Siddharth Manjul", x: "siddharthmanjul" };

  // Only consider papers that explicitly credit this account. A matching name
  // alone does not establish that an X profile belongs to the same contributor.
  const { papers } = schema;
  const profile = "github.com/" + login;
  const bylines = await db.selectDistinct({ name: papers.author }).from(papers).where(and(
    eq(papers.hidden, false),
    inArray(sql`lower(rtrim(${papers.authorHandle}, '/'))`, ["https://" + profile, "https://www." + profile]),
  )).limit(2);
  return { handle, name: bylines.length === 1 ? bylines[0].name : undefined };
}
