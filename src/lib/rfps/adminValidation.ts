import { z } from "zod";
import { isRfpFilename } from "./parse";
import { normalizeRfpStatus, RFP_PROJECTS } from "./types";

const markdown = z.string().trim().min(1).max(200_000).superRefine((value, ctx) => {
  const [heading, ...lines] = value.replace(/\r\n?/g, "\n").split("\n");
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  if (!/^#\s+(?:RFP|RFC)\s+\d{4}:\s+\S/i.test(heading)) {
    issue("Start with a heading such as # RFP 0001: Typed messages.");
    return;
  }

  const fields = new Map<string, string>();
  let headerEnded = false;
  for (const line of lines) {
    if (/^##\s+/.test(line)) break;
    if (!line.trim()) {
      if (fields.size) headerEnded = true;
      continue;
    }

    const field = /^[-*]\s+([^:]+):\s*(.*?)\s*$/.exec(line);
    if (!field || headerEnded) {
      issue("Keep header fields together below the title and start the body with a ## heading.");
      return;
    }
    const key = field[1].trim().toLowerCase();
    const val = field[2];
    if (fields.has(key)) issue("Duplicate header field: " + field[1] + ".");
    fields.set(key, val.toLowerCase());
    if (key === "status" && !normalizeRfpStatus(val)) {
      issue("Choose a valid RFP status.");
    }
    if (["created", "updated", "opens", "closes"].includes(key) && val && !z.iso.date().safeParse(val).success) {
      issue(field[1] + " must be a date in YYYY-MM-DD format.");
    }
    if (key === "starter" && !/^(yes|no)$/i.test(val)) issue("Use yes or no for Starter.");
  }
  if (fields.get("opens") && fields.get("closes") && fields.get("closes")! < fields.get("opens")!) {
    issue("The closing date must be on or after the opening date.");
  }
  if (fields.get("starter") === "yes" && (fields.get("status") ?? "draft") !== "draft") {
    issue("Only drafts can be marked as starters.");
  }
});

export const adminCreateRfpSchema = z.strictObject({
  project: z.enum(RFP_PROJECTS.map((p) => p.project)),
  filename: z.string().max(160).refine(isRfpFilename, "Use a filename such as 0001-typed-messages.md."),
  markdown,
  listed: z.boolean().default(false),
}).superRefine((data, ctx) => {
  const number = /^#\s+(?:RFP|RFC)\s+(\d{4}):/i.exec(data.markdown)?.[1];
  if (number && number !== data.filename.slice(0, 4)) {
    ctx.addIssue({ code: "custom", path: ["markdown"], message: "The heading number must match the filename." });
  }
});

export const adminUpdateRfpSchema = z.strictObject({
  markdown: markdown.optional(),
  listed: z.boolean().optional(),
  revision: z.number().int().positive(),
}).refine((data) => data.markdown !== undefined || data.listed !== undefined, {
  message: "Provide Markdown or change the publication setting.",
});
