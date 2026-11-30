import { normalizeSection, parseBody } from "../parseBody";
import type { BodyBlock } from "../papers";

export type TocEntry = { id: string; label: string; level: 2 | 3 };

function paperBlocks(markdown: string): BodyBlock[] {
  return parseBody(markdown).flatMap((section) => {
    const blocks = normalizeSection(section);
    return section.heading
      ? [{ type: "heading" as const, level: 2 as const, text: section.heading }, ...blocks]
      : blocks;
  });
}

/** Preserve standard fenced snippets verbatim. The paper parser also accepts
 * legacy malformed fences and can interpret lines inside them as headings. */
function parseBlocks(markdown: string): BodyBlock[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: BodyBlock[] = [];
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    const fence = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s]*)[^\n]*$/.exec(lines[i]);
    if (!fence) continue;
    blocks.push(...paperBlocks(lines.slice(start, i).join("\n")));
    const closing = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}[ \\t]*$`);
    const contentStart = i + 1;
    i = contentStart;
    while (i < lines.length && !closing.test(lines[i])) i++;
    blocks.push({ type: "code", lang: fence[2].toLowerCase(), code: lines.slice(contentStart, i).join("\n") });
    start = i + 1;
  }
  return blocks.concat(paperBlocks(lines.slice(start).join("\n")));
}

export function readRfpBody(markdown: string) {
  const headings: TocEntry[] = [];
  const ids = new Set<string>();
  const content = parseBlocks(markdown).map((block) => {
    if (block.type !== "heading" || block.level === 4) return { block };
    const label = block.text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[`*]/g, "");
    const base = label.normalize("NFKC").toLowerCase()
      .replace(/[^\p{L}\p{N}_\s-]/gu, "").trim().replace(/\s+/g, "-") || "section";
    let id = base;
    for (let suffix = 2; ids.has(id); suffix++) id = `${base}-${suffix}`;
    ids.add(id);
    const heading: TocEntry = { id, label, level: block.level };
    headings.push(heading);
    return { block, heading };
  });
  return { headings, content };
}
