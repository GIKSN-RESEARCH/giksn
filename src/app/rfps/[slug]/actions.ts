"use server";

import { saveRfpComment } from "@/lib/rfps/comments";

// Return the refreshed discussion and section counts with the write so other
// in-progress forms can stay mounted while the page updates.
export async function postRfpReply(slug: string, input: unknown) {
  if (typeof slug !== "string") return "Invalid RFP.";
  const result = await saveRfpComment(slug, input);
  return result.ok ? null : result.error;
}
