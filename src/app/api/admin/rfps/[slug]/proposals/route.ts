import { z } from "zod";
import { listOffersForReview, reviewOffer } from "@/db/rfps";
import { json, parseJson, requireAdmin } from "@/lib/api";
import { PROPOSAL_STATES } from "@/lib/rfps/types";
import { revalidateRfps } from "@/lib/rfps/revalidate";
import { failure } from "../../responses";

type Context = { params: Promise<{ slug: string }> };
const review = z.strictObject({ id: z.uuid(), state: z.enum(PROPOSAL_STATES), previousState: z.enum(PROPOSAL_STATES) });

export async function GET(req: Request, { params }: Context) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    return json({ proposals: await listOffersForReview((await params).slug) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) { return failure(err); }
}

export async function PATCH(req: Request, { params }: Context) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const body = await parseJson(req, review);
  if (!body.ok) return body.response;
  try {
    const { id, state, previousState } = body.data;
    const proposal = await reviewOffer((await params).slug, id, state, previousState);
    revalidateRfps();
    return json({ proposal });
  } catch (err) { return failure(err); }
}
