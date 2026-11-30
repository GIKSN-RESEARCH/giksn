ALTER TABLE "comments"
  ADD COLUMN "anchor" text,
  ADD CONSTRAINT "comments_anchor_requires_rfp" CHECK ("anchor" IS NULL OR "rfp_slug" IS NOT NULL);
