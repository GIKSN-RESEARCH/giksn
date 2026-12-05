import { revalidatePath } from "next/cache";
import { addComment, InvalidReplyError } from "@/db/queries";
import { RfpWriteError } from "@/db/rfps";
import { createRfpCommentSchema } from "@/lib/validators";

export async function saveRfpComment(slug: string, input: unknown) {
  const parsed = createRfpCommentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: "Validation failed.", status: 422, issues: parsed.error.issues };
  }
  try {
    const { publicSlug, ...comment } = await addComment({ rfpSlug: slug }, parsed.data);
    revalidatePath(`/rfps/${publicSlug}`);
    revalidatePath("/rfps");
    return { ok: true as const, comment };
  } catch (err) {
    if (err instanceof RfpWriteError) return { ok: false as const, error: err.message, status: err.status };
    if (err instanceof InvalidReplyError) return { ok: false as const, error: err.message, status: 400 };
    return { ok: false as const, error: "Failed to add comment.", status: 500 };
  }
}
