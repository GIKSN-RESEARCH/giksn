import assert from "node:assert/strict";
import { test } from "node:test";
import { getRfpRelations } from "../src/lib/rfps";
import { isRfpFilename, parseRfp, rfpSlug } from "../src/lib/rfps/parse";
import { normalizeRfpStatus, proposalWindowState, RFP_PROJECTS } from "../src/lib/rfps/types";

const [thinkgraph, inference] = RFP_PROJECTS;

test("parses a complete header and the first summary paragraph", () => {
  const rfp = parseRfp(thinkgraph, "0006-graph-runtime.md", [
    "# RFC 0006: The graph runtime",
    "",
    "- STATUS: accepted",
    "- Author: @editor",
    "- Opens: 2026-11-29",
    "- Closes: 2026-12-21",
    "- Skills: Rust, async, Rust",
    "- Est. build: 4-6 weeks",
    "- Area: Runtime",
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
  assert.equal(rfp.area, "Runtime");
  assert.equal(rfp.opens, "2026-11-29");
  assert.equal(rfp.closes, "2026-12-21");
  assert.equal(rfp.estBuild, "4–6 weeks");
  assert.deepEqual(rfp.skills, ["Rust", "async"]);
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
  assert.equal(rfpSlug(thinkgraph, "0001-typed-messages.md"), "typed-messages");
  assert.equal(rfpSlug(inference, "0001-typed-messages.md", new Set(["typed-messages"])), "inference-typed-messages");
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
  assert.match(body, /\[Types\]\(\/rfps\/thinkgraph-0002#errors\)/);
  assert.match(body, /\[elsewhere\]\(https:\/\/example\.com\)/);
  assert.match(body, /\[CPU\]\(\/rfps\/inference-0001\)/);
  assert.match(body, /!\[Message flow\]\(\/rfp-assets\/thinkgraph\/images\/flow\.svg "Flow"\)/);
  assert.match(body, /!\[Inputs\]\(\/rfp-assets\/thinkgraph\/inputs\.png 'Inputs'\)/);
  assert.ok(body.includes("`[types](0002-types.md)`"));
  assert.ok(body.includes("```md\n[types](0002-types.md)\n```"));
});

test("dependency and neighbour links stay within each project", () => {
  const types = parseRfp(thinkgraph, "0001-types.md", "# RFP 0001: Types");
  const graph = parseRfp(thinkgraph, "0002-graph.md", "# RFP 0002: Graph\n- Depends on: RFP 0001");
  const cpu = parseRfp(inference, "0001-cpu.md", "# RFP 0001: CPU");
  const all = [cpu, graph, types];
  assert.deepEqual(getRfpRelations(types, all), {
    previous: undefined, next: graph, dependencies: [], dependents: [graph],
  });
  assert.deepEqual(getRfpRelations(graph, all), {
    previous: types, next: undefined, dependencies: [types], dependents: [],
  });
});

test("the starter designation is opt-in and leaves the Draft workflow intact", () => {
  const draft = "# RFP 0001: Types\n- Status: Draft";
  const normal = parseRfp(thinkgraph, "0001-types.md", draft);
  const starter = parseRfp(thinkgraph, "0001-types.md", draft + "\n- Starter: yes");
  assert.equal(normal.starter, false);
  assert.equal(starter.starter, true);
  assert.equal(starter.status, "Draft");
});

test("status aliases and inclusive proposal windows", () => {
  for (const [value, canonical] of [
    ["Draft","Draft"], ["Open for proposals","Open for proposals"], ["Final comment period","Final comment"],
    ["Final comment","Final comment"], ["Rejected","Closed"], ["Closed","Closed"], ["Accepted","Accepted"],
  ]) assert.equal(normalizeRfpStatus(value), canonical);
  const date = { status: "Open for proposals" as const, opens: "2026-11-30", closes: "2026-12-21" };
  assert.equal(proposalWindowState(date,"2026-11-29"),"upcoming");
  assert.equal(proposalWindowState(date,"2026-11-30"),"open");
  assert.equal(proposalWindowState(date,"2026-12-21"),"open");
  assert.equal(proposalWindowState(date,"2026-12-22"),"closed");
  assert.equal(proposalWindowState({ ...date, status: "Closed" },"2026-12-21"),"unavailable");
});
