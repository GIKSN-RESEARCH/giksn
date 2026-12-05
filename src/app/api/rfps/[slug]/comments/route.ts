import { error, json } from "@/lib/api";
import { saveRfpComment } from "@/lib/rfps/comments";

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  let input: unknown;
  try {
    input = await req.json();
  } catch {
    return error("Body must be valid JSON.", 400);
  }
  const result = await saveRfpComment(slug, input);
  if (!result.ok) return error(result.error, result.status, { issues: result.issues });
  return json({ comment: result.comment }, 201);
}
