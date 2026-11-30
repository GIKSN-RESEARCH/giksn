# Editing the RFP catalogue

Add a Markdown file under `thinkgraph/` or `inference/`. Use a four-digit number that is unique within the project, followed by a short slug, for example `0006-graph-runtime.md`. The filename determines the public URL and the discussion thread. Keep it when you change a title.

```markdown
# RFP 0006: The graph runtime

- Status: Draft
- Created: 2026-11-30

## Summary

Write one short paragraph describing the design and the question it addresses.
```

Use `Draft`, `Final comment period`, `Accepted` or `Rejected`. Add `Author` for a named author, `Updated` when you revise the text and `Decision` when a review concludes. Dates use `YYYY-MM-DD`. The first publication uses the creation date for both date fields.

List dependencies in a header field such as `- Depends on: RFP 0001, RFP 0002`. Each number must exist within the same project. In the body, link to another design with its filename, for example `[typed messages](0001-typed-messages.md)`. Store images in `public/rfp-assets/<project>/` and reference them relative to that directory in the Markdown.

The site publishes catalogue edits on its next deployment.

## Testing a local preview

The browser scenarios use three example proposals in `e2e/fixtures/rfps/`. Start a local server with your development database and `RFP_PREVIEW_FIXTURES=1`. For a production-mode local preview, set the flag for both the build and the server. Vercel deployments always use `content/rfps/`.

Run `bunx playwright install chromium` once. With the fixture server running, run `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 bun run test:e2e`, adjusting the port to match your preview.
