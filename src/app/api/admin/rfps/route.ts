import { createRfp, listAdminRfps } from "@/db/rfps";
import { json, parseJson, requireAdmin } from "@/lib/api";
import { adminCreateRfpSchema } from "@/lib/rfps/adminValidation";
import { failure, saved } from "./responses";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    return json({ rfps: await listAdminRfps() }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (cause) {
    return failure(cause);
  }
}

export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const parsed = await parseJson(req, adminCreateRfpSchema);
  if (!parsed.ok) return parsed.response;
  try {
    return saved(await createRfp(parsed.data), 201);
  } catch (cause) {
    return failure(cause);
  }
}
