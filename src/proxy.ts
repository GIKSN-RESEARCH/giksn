import { and, eq, or, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { rfps } from "@/db/schema";

// Resolve reference URLs before the shared loading boundary streams headers.
// HTTP redirects retain query parameters and work for clients without JavaScript.
export async function proxy(request: NextRequest) {
  const ref = request.nextUrl.pathname.slice("/rfps/".length);
  const [project, number] = ref.split("-");
  const reference = ref === project + "-" + number
    ? and(eq(rfps.project, project), sql`left(${rfps.filename}, 4) = ${number}`)
    : eq(rfps.slug, ref);
  const [entry] = await db.select({ canonical: rfps.publicSlug }).from(rfps)
    .where(and(eq(rfps.listed, true), or(reference, eq(rfps.publicSlug, ref)))).limit(1);
  if (!entry || entry.canonical === ref) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/rfps/" + entry.canonical;
  return NextResponse.redirect(url, 308);
}

export const config = { matcher: ["/rfps/:ref((?:thinkgraph|inference)-[0-9]{4}(?:-[a-z0-9-]+)?)"] };
