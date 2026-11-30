import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { getRfpRelations, getRfps } from "../src/lib/rfps";
import { isRfpFilename, parseRfp, rfpSlug } from "../src/lib/rfps/parse";
import { RFP_PROJECTS } from "../src/lib/rfps/types";

const [thinkgraph, inference] = RFP_PROJECTS;

test("parses a complete header and the first summary paragraph", () => {
  const rfp = parseRfp(thinkgraph, "0006-graph-runtime.md", [
    "# RFC 0006: The graph runtime",
    "",
    "- STATUS: accepted",
    "- Author: @editor",
    "- Created: 2026-11-28",
    "- Updated: 2026-11-30",
    "- Decision: Keep the smaller interface.",
    "- Depends on: RFP 0002, RFC 0003, TG-0002",
    "- Other field: ignored",
    "",
    "## Summary",
    "",
    "A **design** for a [graph](0002-types.md)",
    "with `typed` messages.",
    "",
    "Another paragraph.",
    "",
    "## Implementation",
    "",
    "- Status: Rejected",
  ].join("\r\n"));
  assert.equal(rfp.id, "TG-0006");
  assert.equal(rfp.title, "The graph runtime");
  assert.equal(rfp.projectLabel, "ThinkGraph");
  assert.equal(rfp.author, "editor");
  assert.equal(rfp.created, "2026-11-28");
  assert.equal(rfp.updated, "2026-11-30");
  assert.equal(rfp.status, "Accepted");
  assert.equal(rfp.decision, "Keep the smaller interface.");
  assert.deepEqual(rfp.dependsOn, ["TG-0002", "TG-0003"]);
  assert.equal(rfp.summary, "A design for a graph with typed messages.");
  assert.match(rfp.body, /^## Summary/);
  assert.equal(rfp.readMinutes, 1);
});

test("optional fields are nullable and placeholders are never published as authors", () => {
  const parse = (meta = "") => parseRfp(inference, "0001-example.md", "# RFP 0001: Example\n" + meta);
  const empty = parse();
  assert.equal(empty.id, "IE-0001");
  assert.equal(empty.author, null);
  assert.equal(empty.status, "Draft");
  assert.equal(empty.created, null);
  assert.equal(empty.updated, null);
  assert.equal(empty.decision, null);
  assert.deepEqual(empty.dependsOn, []);
  assert.equal(empty.summary, "");
  assert.equal(parse("- Author: <github-handle>").author, null);
  assert.equal(parse("- Created: 2026-02-31").created, null);
  assert.equal(parse("- Created: 2026-11-30").updated, "2026-11-30");
  assert.equal(parse("- Decision: ").decision, null);
});

test("an unknown status warns and is treated as Draft", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const rfp = parseRfp(thinkgraph, "0001-example.md", "# RFP 0001: Example\n- status: proposed");
  assert.equal(rfp.status, "Draft");
  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /thinkgraph-0001-example/);
});

test("stable slugs come from project and filename even if the title changes", () => {
  assert.equal(rfpSlug(thinkgraph, "0001-typed-messages.md"), "thinkgraph-0001-typed-messages");
  assert.equal(rfpSlug(inference, "0001-typed-messages.md"), "inference-0001-typed-messages");
  for (const name of ["README.md", "0000-template.md", "0001-invalid name.md", "../0001-test.md"]) {
    assert.equal(isRfpFilename(name), false);
  }
  assert.throws(() => parseRfp(thinkgraph, "0001-example.md", "# RFP 0002: Example"), /heading/);
});

test("rewrites Markdown and image links locally and preserves code examples", () => {
  const body = parseRfp(thinkgraph, "0001-example.md", [
    "# RFP 0001: Example",
    "",
    "## Summary",
    "",
    "[Types](./0002-types.md#errors) and [elsewhere](https://example.com).",
    "[CPU](../inference/0001-cpu.md)",
    "",
    '![Message flow](./images/flow.svg "Flow")',
    "![Inputs](inputs.png 'Inputs')",
    "",
    "See `[types](0002-types.md)` for the Markdown syntax.",
    "",
    "```md",
    "[types](0002-types.md)",
    "```",
  ].join("\n")).body;
  assert.match(body, /\[Types\]\(\/rfps\/thinkgraph-0002-types#errors\)/);
  assert.match(body, /\[elsewhere\]\(https:\/\/example\.com\)/);
  assert.match(body, /\[CPU\]\(\/rfps\/inference-0001-cpu\)/);
  assert.match(body, /!\[Message flow\]\(\/rfp-assets\/thinkgraph\/images\/flow\.svg "Flow"\)/);
  assert.match(body, /!\[Inputs\]\(\/rfp-assets\/thinkgraph\/inputs\.png 'Inputs'\)/);
  assert.ok(body.includes("`[types](0002-types.md)`"));
  assert.ok(body.includes("```md\n[types](0002-types.md)\n```"));
});

test("a local catalogue resolves project-scoped dependencies and neighbours", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "giksn-rfps-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(getRfps(root), []);
  for (const project of RFP_PROJECTS) mkdirSync(path.join(root, project.project));
  const put = (project: string, name: string, contents: string) =>
    writeFileSync(path.join(root, project, name), contents);
  put("thinkgraph", "README.md", "Ignored");
  put("thinkgraph", "0000-template.md", "Ignored");
  put("thinkgraph", "0001-types.md", "# RFP 0001: Types");
  put("thinkgraph", "0002-graph.md", "# RFP 0002: Graph\n- Depends on: RFP 0001");
  put("inference", "0001-cpu.md", "# RFP 0001: CPU");
  const all = getRfps(root);
  assert.equal(all.length, 3);
  const types = all.find((entry) => entry.id === "TG-0001")!;
  const graph = all.find((entry) => entry.id === "TG-0002")!;
  assert.deepEqual(getRfpRelations(types, all), {
    previous: undefined, next: graph, dependencies: [], dependents: [graph],
  });
  assert.deepEqual(getRfpRelations(graph, all), {
    previous: types, next: undefined, dependencies: [types], dependents: [],
  });
  put("thinkgraph", "0003-more.md", "# RFP 0003: More\n- Depends on: RFP 0099");
  assert.throws(() => getRfps(root), /Invalid dependency TG-0099 in TG-0003/);
});

test("sample designs require an explicit local fixture preview", (t) => {
  const preview = process.env.RFP_PREVIEW_FIXTURES;
  const hosting = process.env.VERCEL;
  t.after(() => {
    if (preview === undefined) delete process.env.RFP_PREVIEW_FIXTURES;
    else process.env.RFP_PREVIEW_FIXTURES = preview;
    if (hosting === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = hosting;
  });
  delete process.env.RFP_PREVIEW_FIXTURES;
  delete process.env.VERCEL;
  const published = getRfps(path.resolve("content/rfps"));
  assert.deepEqual(getRfps(), published);
  process.env.RFP_PREVIEW_FIXTURES = "1";
  assert.deepEqual(getRfps().map((rfp) => rfp.id), ["IE-0001", "TG-0001", "TG-0002"]);
  process.env.VERCEL = "1";
  assert.deepEqual(getRfps(), published);
});
