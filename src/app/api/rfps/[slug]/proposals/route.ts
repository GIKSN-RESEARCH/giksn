import { z } from "zod";
import { RfpWriteError, submitOffer } from "@/db/rfps";
import { error, json, parseJson } from "@/lib/api";
import { revalidateRfps } from "@/lib/rfps/revalidate";

const text = (limit: number) => z.string().trim().min(1).max(limit);
const offer = z.strictObject({
  title: text(180), author: text(80), availability: text(2000), scope: text(5000),
  approach: text(5000), milestones: text(5000), verification: text(5000),
});

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const parsed = await parseJson(req, offer);
  if (!parsed.ok) return parsed.response;
  try {
    const proposal = await submitOffer((await ctx.params).slug, parsed.data);
    revalidateRfps();
    return json({ proposal }, 201);
  } catch (err) {
    return err instanceof RfpWriteError ? error(err.message, err.status) : error("Could not save the proposal.", 500);
  }
}
