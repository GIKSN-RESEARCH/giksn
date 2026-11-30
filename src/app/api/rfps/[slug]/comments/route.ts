import { revalidatePath } from "next/cache";

import { addComment, InvalidReplyError } from "@/db/queries";
import { RfpWriteError } from "@/db/rfps";
import { error, json, parseJson } from "@/lib/api";
import { createRfpCommentSchema } from "@/lib/validators";

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const parsed = await parseJson(req, createRfpCommentSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { publicSlug, ...comment } = await addComment({ rfpSlug: slug }, parsed.data);
    revalidatePath(`/rfps/${publicSlug}`);
    revalidatePath("/rfps");
    return json({ comment }, 201);
  } catch (e) {
    if (e instanceof RfpWriteError) return error(e.message, e.status);
    if (e instanceof InvalidReplyError) return error(e.message, 400);
    return error("Failed to add comment.", 500);
  }
}
