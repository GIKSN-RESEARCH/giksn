ALTER TABLE "comments"
  ADD COLUMN "rfp_slug" text,
  ALTER COLUMN "paper_id" DROP NOT NULL,
  ADD CONSTRAINT "comments_one_subject" CHECK (num_nonnulls("paper_id", "rfp_slug") = 1);
--> statement-breakpoint
CREATE INDEX "comments_rfp_idx" ON "comments" ("rfp_slug") WHERE "rfp_slug" IS NOT NULL;
