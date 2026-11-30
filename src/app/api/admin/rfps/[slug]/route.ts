import { updateRfp } from "@/db/rfps";
import { parseJson, requireAdmin } from "@/lib/api";
import { adminUpdateRfpSchema } from "@/lib/rfps/adminValidation";
import { failure, saved } from "../responses";

export async function PATCH(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const parsed = await parseJson(req, adminUpdateRfpSchema);
  if (!parsed.ok) return parsed.response;
  const { slug } = await ctx.params;
  try {
    return saved(await updateRfp(slug, parsed.data));
  } catch (cause) {
    return failure(cause);
  }
}
