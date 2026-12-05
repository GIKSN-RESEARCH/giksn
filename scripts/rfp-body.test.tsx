import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RfpBody } from "../src/components/rfps/RfpBody";
import { DiagramFigure, MermaidBlock } from "../src/components/rfps/MermaidBlock";
import { HighlightedCode } from "../src/components/rfps/HighlightedCode";
import { RfpToc } from "../src/components/rfps/RfpToc";
import { readRfpBody } from "../src/lib/rfps/body";
import { parseRfp } from "../src/lib/rfps/parse";
import { RFP_PROJECTS } from "../src/lib/rfps/types";

test("numbered phases and indented requirements retain their hierarchy outside code", () => {
  const body = [
    "## Design", "1. Foundation", "   - **Typed** messages", "   - Model adapters", "2. Runtime",
    "", "- Errors", "  - `Fatal` stops the run.", "- Retries",
    "", "~~~text", "1. Example", "  - Literal", "~~~",
    "## Open questions", "- What first?", "  - Consider time.", "- What next?",
  ].join("\n");
  const html = renderToStaticMarkup(<RfpBody body={body} />);
  assert.match(html, /<ol class="rfp-steps" start="1"><li>Foundation<ul><li><strong>Typed<\/strong> messages<\/li><li>Model adapters<\/li><\/ul><\/li><li>Runtime<\/li><\/ol>/);
  assert.match(html, /<li>Errors<ul><li><code[^>]*>Fatal<\/code> stops the run\.<\/li><\/ul><\/li><li>Retries<\/li>/);
  assert.ok(html.includes("1. Example\n  - Literal"));
  assert.ok(html.includes("What first?<ul><li>Consider time.</li></ul>"));
  assert.match(html, /id="q2"/);
  assert.doesNotMatch(html, /id="q3"/);
});

test("a Rust attribute in the resource title still links to the canonical RFP", () => {
  const tools = parseRfp(RFP_PROJECTS[0], "0003-tools.md", "# RFP 0003: Tools and the #[tool] macro");
  const ref = "[RFP 0003: Tools and the #[tool] macro](0003-tools.md#summary)";
  const { body } = parseRfp(RFP_PROJECTS[0], "0009-agents.md",
    "# RFP 0009: Agents\n\n## Resources\n\n- " + ref + "\n- `" + ref + "`");
  const html = renderToStaticMarkup(<RfpBody body={body} resources={[tools]} dependsOn={[tools.id]} />);
  assert.ok(html.includes('href="/rfps/tools#summary"'));
  assert.ok(html.includes("Tools and the #[tool] macro</a>"));
  assert.ok(html.includes(ref + "</code>"));
});

test("the TOC matches visible headings, disambiguates repeated IDs and skips fenced headings", () => {
  const body = "## One\n\nText\n\n### Details\n\n```shell\n## Hidden\n```\n\n## One\n\n#### Also outside the TOC";
  const { headings } = readRfpBody(body, true);
  assert.deepEqual(headings.map(({ id, level }) => [id, level]), [["one", 2], ["details", 3], ["one-2", 2], ["respond", 2]]);
  const content = renderToStaticMarkup(<RfpBody body={body} />);
  const toc = renderToStaticMarkup(<RfpToc headings={headings} proposalCount={2} replies={1} showProposals />);
  for (const heading of headings.filter(h => h.id !== "respond")) assert.ok(content.includes(`id="${heading.id}"`));
  for (const {id} of headings.filter(h => h.level === 2)) assert.ok(toc.includes(`href="#${id}"`));
  assert.ok(!toc.includes('href="#hidden"') && !toc.includes('href="#details"'));
  assert.ok(toc.includes("<details"));
  assert.match(content, /id="one" class="sr-only/);
  assert.ok(content.includes("Copy link to Details"));
});

test("Mermaid keeps its source readable on first render, then displays its diagram", () => {
  const source = "flowchart LR\n A --> B";
  const initial = renderToStaticMarkup(<MermaidBlock source={source} />);
  assert.ok(initial.includes("Diagram"));
  assert.ok(initial.includes("<pre><code>flowchart LR"));
  const svg = '<svg role="img" viewBox="0 0 100 50"><title>Architecture</title></svg>';
  const ready = renderToStaticMarkup(<DiagramFigure source={"%% caption: The cycle\n" + source} number={2} svg={svg} />);
  assert.match(ready, /Figure 2 · The cycle/);
  assert.match(ready, /View source/);
  assert.ok(ready.includes(svg));
  assert.ok(!ready.includes("<pre>"));
});

test("the body uses paper tables and blockquotes and renders images with captions", () => {
  const body = '## Results\n\n| Data | Size |\n| --- | ---: |\n| journal | 4 |\n\n> **Decision** Keep the journal.\n\n![Storage diagram](/storage.png "Storage path")';
  const html = renderToStaticMarkup(<RfpBody body={body} />);
  assert.ok(html.includes('class="prose-table"'));
  assert.ok(html.includes('class="rfp-callout"'));
  assert.ok(html.includes('alt="Storage diagram"'));
  assert.ok(html.includes('loading="lazy"'));
  assert.ok(html.includes("Storage path"));
});

test("RFP code is escaped and highlighted in every requested language", () => {
  const snippets = {
    rust: "fn main() {}", toml: '[project]\nname="ThinkGraph"', json: '{"id":1}',
    yaml: "project: ThinkGraph", sql: "SELECT id FROM papers", typescript: 'const name: string = "graph"',
    shell: 'echo "$HOME"',
  };
  for (const [lang, code] of Object.entries(snippets)) {
    const html = renderToStaticMarkup(<HighlightedCode lang={lang} code={code} />);
    assert.ok(html.includes('class="hljs-'), lang);
    assert.ok(html.includes('aria-label="Copy code"'));
  }
  const html = renderToStaticMarkup(<HighlightedCode lang="unsupported" code="<script>hello</script>" />);
  assert.ok(html.includes("&lt;script&gt;"));
});

test("GFM tables preserve escaped pipes, pad short rows and support single columns", () => {
  const body = "## Table\n\n| A | B |\n| - | -: |\n| one\\|two |\n\n| Value |\n| - |\n| one |";
  const html = renderToStaticMarkup(<RfpBody body={body} />);
  assert.equal(html.match(/class="prose-table"/g)?.length, 2);
  assert.ok(html.includes("one|two</td>"));
  assert.ok(html.includes('style="text-align:right"></td>'));
});

test("open questions, filename fences, optional work and resource links use the article patterns", () => {
  const body = "## Summary\n\nA plan.\n\n## Open questions\n\n- How is state saved?\n- When does it expire?\n\n## Design\n\n### Nice to have\n\n- A trace.\n\n```rust title=state.rs\nfn state() {}\n```\n\n## Resources\n\n- [State](/rfps/thinkgraph-0002#design)";
  const resource = { id: "TG-0002", project: "thinkgraph" as const, number: "0002", slug: "storage", storageSlug: "thinkgraph-0002-storage", title: "Storage" };
  const html = renderToStaticMarkup(<RfpBody body={body} counts={{q1: 2}} resources={[resource]} dependsOn={["TG-0002"]} />);
  assert.match(html, /id="q1"/);
  assert.match(html, /\?on=q1#conversation">2 replies/);
  assert.match(html, /\?on=q2#conversation">0 replies/);
  assert.match(html, /rust · state.rs/);
  assert.match(html, /rfp-optional/);
  assert.match(html, /href="\/rfps\/storage#design"/);
  assert.match(html, /Depends on/);
});
