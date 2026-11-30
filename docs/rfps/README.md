# Editing RFPs

Sign in at `/admin`, open **RFPs** and select **Add RFP**. Enter a project, a four-digit number and a short slug. These identify the public page and its conversation, so the editor keeps them fixed when you revise the text.

Use **Draft**, **Final comment period**, **Accepted** or **Rejected** to describe the design's review status. A starter draft is a draft that introduces a design for discussion. Publication is a separate choice. Keep a proposal unlisted while preparing it, then publish it to add it to the public index and sitemap. Unpublishing preserves the record and its replies.

Start the Markdown body with `## Summary` and a short paragraph. That paragraph also appears on the listing and in share descriptions. Use section headings, fenced code blocks, Markdown tables and fenced Mermaid diagrams in the rest of the body. Add dependencies by reference number within the same project. In the text, link to an RFP by its public path or its numbered Markdown filename.

The website stores RFPs in PostgreSQL. Migration 0015 adds the three initial starter drafts. Later edits and publication changes take effect through the dashboard.

## Local checks

Run the project's migrations against a local development database before starting the site. The public browser tests exercise the starter drafts on a freshly migrated database. Install the browser with `bunx playwright install chromium`, then run `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 bun run test:e2e` with the local preview running on the matching port.

To include the authenticated browser scenarios, set `RFP_E2E_DATABASE_URL` to the same disposable local database used by the preview. For the admin API tests, set `TEST_DATABASE_URL` to that database and `RFP_ADMIN_TEST_URL` to the local server, then run `bun run test:rfp-admin`. Both suites create temporary accounts and proposals for their checks.
