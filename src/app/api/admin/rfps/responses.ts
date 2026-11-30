import { RfpWriteError, type AdminRfp } from "@/db/rfps";
import { error, json } from "@/lib/api";
import { revalidateRfps } from "@/lib/rfps/revalidate";

export function saved(rfp: AdminRfp, status = 200) {
  revalidateRfps();
  return json({ rfp }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function failure(cause: unknown) {
  if (cause instanceof RfpWriteError) return error(cause.message, cause.status);
  return error("Unable to access the RFP catalogue.", 500);
}
