import { normalizeSection, parseBody } from "../parseBody";
import type { BodyBlock } from "../papers";

export type ReplyAnchor = { id: string; label: string };
export type TocEntry = ReplyAnchor & { level: 2 | 3; number?: string };
export type RfpList = {
  type: "list";
  start?: number;
  items: { text: string; nested: RfpList[] }[];
};
type BodyItem = {
  block: Exclude<BodyBlock, { type: "list" }> | RfpList;
  heading?: TocEntry;
  filename?: string;
  questions?: (ReplyAnchor & RfpList["items"][number])[];
};

function paperBlocks(markdown: string): BodyItem[] {
  return parseBody(markdown).flatMap((section) => {
    const blocks = normalizeSection(section).map((block): BodyItem => {
      if (block.type !== "list") return { block };
      return { block: { type: "list", items: block.items.map(text => ({ text, nested: [] })) } };
    });
    if (section.heading) blocks.unshift({ block: { type: "heading", level: 2, text: section.heading } });
    return blocks;
  });
}

// RFPs use numbered work phases and indented requirements. Keep their structure
// before the shared article parser flattens lists into strings.
const listMarker = /^( *)(?:[-*+]|(\d{1,9})[.)])[ \t]+(.*)$/;

function readList(lines: string[], index: number, first: RegExpExecArray): { block: RfpList; next: number } {
  const indent = first[1].length;
  const block: RfpList = { type: "list", items: [] };
  if (first[2]) block.start = Number(first[2]);
  while (index < lines.length) {
    const marker = listMarker.exec(lines[index]);
    if (!marker || marker[1].length < indent) break;
    if (marker[1].length > indent) {
      const child = readList(lines, index, marker);
      block.items[block.items.length - 1].nested.push(child.block);
      index = child.next;
      continue;
    }
    if (Boolean(marker[2]) !== (block.start !== undefined)) break;
    block.items.push({ text: marker[3].trim(), nested: [] });
    index++;
  }
  return { block, next: index };
}

/** Keep fenced code verbatim so headings and list items in examples never become reply targets. */
function parseBlocks(markdown: string): BodyItem[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const items: BodyItem[] = [];
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    const marker = listMarker.exec(lines[i]);
    if (marker) {
      items.push(...paperBlocks(lines.slice(start, i).join("\n")));
      const list = readList(lines, i, marker);
      items.push({ block: list.block });
      start = list.next;
      i = start - 1;
      continue;
    }
    const fence = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s]*)(.*)$/.exec(lines[i]);
    if (!fence) continue;
    items.push(...paperBlocks(lines.slice(start, i).join("\n")));
    const closing = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}[ \\t]*$`);
    const title = /(?:^|\s)title=(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(fence[3]);
    const contentStart = ++i;
    while (i < lines.length && !closing.test(lines[i])) i++;
    items.push({
      block: { type: "code", lang: fence[2].toLowerCase(), code: lines.slice(contentStart, i).join("\n") },
      filename: title?.slice(1).find(Boolean),
    });
    start = i + 1;
  }
  return items.concat(paperBlocks(lines.slice(start).join("\n")));
}

export function readRfpBody(markdown: string, includeRespond = false) {
  const content = parseBlocks(markdown);
  const headings: TocEntry[] = [];
  const anchors: ReplyAnchor[] = [];
  // These IDs belong to the generated page, independently of authors' headings.
  const ids = new Set(["respond", "conversation", "conversation-title", "proposals"]);
  let sectionNumber = 0;
  let questionNumber = 0;
  let openQuestions = false;
  for (const item of content) {
    const block = item.block;
    if (block.type === "list" && openQuestions) {
      item.questions = block.items.map(item => {
        const n = ++questionNumber;
        const question = { id: "q" + n, label: "Q" + n, ...item };
        anchors.push({ id: question.id, label: question.label });
        return question;
      });
    }
    if (block.type !== "heading" || block.level === 4) continue;
    const label = block.text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[`*]/g, "");
    const base = label.normalize("NFKC").toLowerCase()
      .replace(/[^\p{L}\p{N}_\s-]/gu, "").trim().replace(/\s+/g, "-") || "section";
    let id = base;
    const reserved = /^(?:q\d+|proposal-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/;
    for (let suffix = 2; ids.has(id) || reserved.test(id); suffix++) id = `${base}-${suffix}`;
    ids.add(id);
    const heading: TocEntry = { id, label, level: block.level };
    if (block.level === 2) {
      heading.number = String(++sectionNumber).padStart(2, "0");
      openQuestions = label.trim().toLowerCase() === "open questions";
      anchors.push({ id, label: heading.number + " · " + label });
    }
    item.heading = heading;
    headings.push(heading);
  }
  if (includeRespond) {
    const number = String(sectionNumber + 1).padStart(2, "0");
    headings.push({ id: "respond", label: "How to respond", level: 2, number });
    anchors.push({ id: "respond", label: number + " · How to respond" });
  }
  return { headings, content, anchors };
}

export function hasReplyAnchor(anchors: ReplyAnchor[], anchor: string | null | undefined) {
  return anchor == null || anchors.some(target => target.id === anchor);
}

export function proposalReplyAnchors(proposals: { id: string; title: string }[]): ReplyAnchor[] {
  return proposals.map(p => ({ id: "proposal-" + p.id, label: "Proposal · " + p.title }));
}
