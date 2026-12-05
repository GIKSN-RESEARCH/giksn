# Editing RFPs

Sign in at `/admin`, open **RFPs** and choose **Add RFP**. Enter the project, reference number and URL slug. Saving privately lets you preview the design. Publishing adds it to the public index and sitemap. The short URL and reference both work after later edits. Unpublishing preserves replies and build proposals.

For an existing RFP, choose **Edit** in its row. Use **Hide RFP** to take it off the public site or **Show RFP** to publish it again. Private entries stay in the dashboard.

The Vercel build applies the catalogue migrations. Migration 0019 publishes the [21 complete designs](../../content/rfps) once, in working order. It replaces the original drafts and keeps replies and proposals with their topics. Use the dashboard for future changes. Later deployments preserve those edits.

After deploying the catalogue, sign in to **Admin** and select **Purge cache** to refresh the RFP listing, detail pages and sitemap.

Use **Draft**, **Open for proposals**, **Final comment**, **Accepted** or **Closed** to describe the review stage. The starter designation labels early drafts for discussion. Add an area, build estimate and comma-separated skills to help readers find work. Opening and closing dates are optional and inclusive, using UTC. The site accepts build proposals only for a published RFP during its open window.

## Writing the design

The first paragraph of the first section supplies the public summary. Start with `## Summary`, then add sections, tables and fenced code. Name a code sample with `rust title=state.rs` on its opening fence. A Mermaid block can start with `%% caption: The superstep cycle`. Use `## Open questions` followed by a list to give each question its own reply link. The [RFP template](../../public/rfp-template.md) is also available from the public listing.

Select dependencies from other RFPs in the same project. Readers can reply to the entire RFP, a numbered section, a question or a build proposal. Keeping heading text and question order stable preserves those links when revising a design.

## Reviewing build proposals

Readers open **Send a proposal** on an eligible RFP. Their submission appears in the public **Proposals** section with the status **New**. In **Admin → RFPs**, open the corresponding RFP, expand a submission under **Build proposals** and change its **Review status**. Readers see the updated status on the same page. Proposals and their reviews are stored in the website database.

## Local checks

Use a disposable development database and apply the project migrations before running the server. Install Chromium with `bunx playwright install chromium`. Set `PLAYWRIGHT_BASE_URL` to the loopback server and `RFP_E2E_DATABASE_URL` to its database, then run `bun run test:e2e`. The tests create and remove temporary editors, RFPs, proposals and replies.

For the authenticated API suite, set `TEST_DATABASE_URL` to the preview database and `RFP_ADMIN_TEST_URL` to the local server, then run `bun run test:rfp-admin`. The separate `bun run test:db` migration suite requires an empty disposable database.
