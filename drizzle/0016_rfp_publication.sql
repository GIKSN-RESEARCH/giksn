ALTER TABLE rfps ADD COLUMN public_slug text, ADD COLUMN history jsonb NOT NULL DEFAULT '[]', ADD COLUMN decision_date date;
--> statement-breakpoint
-- Leave the original primary key in place for existing conversations. Assign the
-- public address once, including collisions in catalogues edited before this release.
DO $$
DECLARE
  entry record;
  base text;
  candidate text;
BEGIN
  FOR entry IN SELECT * FROM rfps ORDER BY left(filename, 4), project, filename LOOP
    base := substring(entry.filename from 6 for length(entry.filename) - 8);
    candidate := base;
    IF candidate ~ '^(thinkgraph|inference)-[0-9]{4}(-|$)' OR EXISTS (SELECT FROM rfps WHERE public_slug = candidate) THEN
      candidate := entry.project || '-' || base;
    END IF;
    IF candidate ~ '^(thinkgraph|inference)-[0-9]{4}(-|$)' OR EXISTS (SELECT FROM rfps WHERE public_slug = candidate) THEN
      candidate := entry.slug;
    END IF;
    UPDATE rfps SET public_slug = candidate WHERE slug = entry.slug;
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE rfps ALTER COLUMN public_slug SET NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX rfps_public_slug_uniq ON rfps (public_slug);
--> statement-breakpoint
CREATE TABLE rfp_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rfp_slug text NOT NULL REFERENCES rfps(slug) ON DELETE CASCADE,
  title text NOT NULL, author text NOT NULL, availability text NOT NULL,
  scope text NOT NULL, approach text NOT NULL, milestones text NOT NULL, verification text NOT NULL,
  state text NOT NULL DEFAULT 'New' CHECK (state IN ('New','In review','Accepted','Declined')),
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX rfp_proposals_rfp_created_idx ON rfp_proposals(rfp_slug, created_at);
