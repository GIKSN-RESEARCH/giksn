import { and, eq, or, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { rfps } from "@/db/schema";
import { legacyRfpKeys } from "@/lib/rfps/legacy";

// Resolve reference URLs before the shared loading boundary streams headers.
// HTTP redirects retain query parameters and work for clients without JavaScript.
export async function proxy(request: NextRequest) {
  const ref = request.nextUrl.pathname.slice("/rfps/".length);
  const key = legacyRfpKeys.get(ref) ?? ref;
  const match = /^(thinkgraph|inference)-(\d{4})(?:-([a-z0-9-]+))?$/.exec(key);
  if (!match) return NextResponse.next();
  const [, project, number, topic] = match;
  const reference = topic
    ? eq(rfps.slug, key)
    : and(eq(rfps.project, project), sql`left(${rfps.filename}, 4) = ${number}`);
  const [entry] = await db.select({ canonical: rfps.publicSlug }).from(rfps)
    .where(and(eq(rfps.listed, true), or(reference, eq(rfps.publicSlug, ref)))).limit(1);
  if (!entry || entry.canonical === ref) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/rfps/" + entry.canonical;
  return NextResponse.redirect(url, 308);
}

export const config = { matcher: ["/rfps/:ref"] };
