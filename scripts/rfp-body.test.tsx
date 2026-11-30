import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RfpBody } from "../src/components/rfps/RfpBody";
import { DiagramFigure, MermaidBlock } from "../src/components/rfps/MermaidBlock";
import { HighlightedCode } from "../src/components/rfps/HighlightedCode";
import { readRfpBody } from "../src/lib/rfps/body";

test("the TOC matches visible headings, disambiguates repeated IDs and skips fenced headings", () => {
  const body = "## One\n\nText\n\n### Details\n\n```shell\n## Hidden\n```\n\n## One\n\n#### Also outside the TOC";
  const { headings } = readRfpBody(body);
  assert.deepEqual(headings.map(({ id, level }) => [id, level]), [["one", 2], ["details", 3], ["one-2", 2]]);
  const html = renderToStaticMarkup(<RfpBody body={body} />);
  for (const { id } of headings) {
    assert.ok(html.includes(`href="#${id}"`));
    assert.ok(html.includes(`id="${id}"`));
  }
  assert.ok(!html.includes('href="#hidden"'));
  assert.ok(html.includes("<details"));
  assert.ok(html.includes("Copy link to Details"));
});

test("Mermaid keeps its source readable on first render, then displays its diagram", () => {
  const source = "flowchart LR\n A --> B";
  const initial = renderToStaticMarkup(<MermaidBlock source={source} />);
  assert.ok(initial.includes("Diagram"));
  assert.ok(initial.includes("<pre><code>flowchart LR"));
  const svg = '<svg role="img" viewBox="0 0 100 50"><title>Architecture</title></svg>';
  const ready = renderToStaticMarkup(<DiagramFigure source={source} svg={svg} />);
  assert.ok(ready.includes(svg));
  assert.ok(!ready.includes("<pre>"));
});

test("the body uses paper tables and blockquotes and renders images with captions", () => {
  const body = '## Results\n\n| Data | Size |\n| --- | ---: |\n| journal | 4 |\n\n> **Decision** Keep the journal.\n\n![Storage diagram](/storage.png "Storage path")';
  const html = renderToStaticMarkup(<RfpBody body={body} />);
  assert.ok(html.includes('class="prose-table"'));
  assert.ok(html.includes("<blockquote>"));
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
