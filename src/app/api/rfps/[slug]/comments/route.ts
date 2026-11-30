import { revalidatePath } from "next/cache";

import { addComment, InvalidReplyError } from "@/db/queries";
import { error, json, parseJson } from "@/lib/api";
import { getRfp } from "@/lib/rfps";
import { createCommentSchema } from "@/lib/validators";

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  if (!getRfp(slug)) return error("RFP not found.", 404);

  const parsed = await parseJson(req, createCommentSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const comment = await addComment({ rfpSlug: slug }, parsed.data);
    revalidatePath(`/rfps/${slug}`);
    revalidatePath("/rfps");
    return json({ comment }, 201);
  } catch (e) {
    if (e instanceof InvalidReplyError) return error(e.message, 400);
    return error("Failed to add comment.", 500);
  }
}
