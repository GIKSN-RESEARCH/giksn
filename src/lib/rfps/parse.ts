import { posix } from "node:path";
import { parseBody } from "../parseBody";
import { estimateReadingMinutes } from "../readingTime";
import { normalizeRfpStatus, RFP_PROJECTS, type Rfp, type RfpProject } from "./types";

const FILENAME = /^(\d{4})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

export function isRfpFilename(name: string) {
  return FILENAME.test(name) && name !== "0000-template.md";
}

export function rfpSlug(project: RfpProject, filename: string, occupied: ReadonlySet<string> = new Set()): string {
  if (!isRfpFilename(filename)) {
    throw new Error("Invalid RFP filename: " + filename);
  }
  const base = filename.slice(5, -3);
  // Keep reference and legacy URLs addressable even when an editor uses one as a title.
  const candidates = [base, project.project + "-" + base];
  return candidates.find(slug => !occupied.has(slug) && !/^(thinkgraph|inference)-[0-9]{4}(?:-|$)/.test(slug))
    ?? project.project + "-" + filename.slice(0, -3);
}

function isoDate(value?: string): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}

function dependencyIds(value: string | undefined, project: RfpProject): string[] {
  if (!value) return [];
  const ids = value.split(",").map((ref) => {
    const match = /^(?:(RFP|RFC|[a-z]+)[ -]?)?(\d{4})$/i.exec(ref.trim());
    if (!match || (match[1] && !["RFP", "RFC", project.prefix].includes(match[1].toUpperCase()))) {
      throw new Error("Invalid dependency in " + project.label + ": " + ref);
    }
    return project.prefix + "-" + match[2];
  });
  return [...new Set(ids)];
}

function localTarget(url: string, isImage: boolean, project: RfpProject): string {
  if (/^(?:[a-z][a-z\d+.-]*:|[/#?])/i.test(url)) return url;
  const [, filepath, suffix] = /^([^?#]*)(.*)$/.exec(url)!;
  const name = posix.normalize(filepath);
  if (isImage) {
    if (name.startsWith("../")) throw new Error("Image outside its RFP asset directory: " + url);
    return "/rfp-assets/" + project.project + "/" + name + suffix;
  }
  const resolved = posix.join(project.project, name);
  const target = RFP_PROJECTS.find((entry) => entry.project === posix.dirname(resolved));
  const file = posix.basename(resolved);
  return target && isRfpFilename(file) ? "/rfps/" + target.project + "-" + file.slice(0, 4) + suffix : url;
}

// Only rewrite Markdown destinations in prose. Examples in code stay verbatim.
function rewriteBody(body: string, project: RfpProject): string {
  let fence = "";
  const lines = body.split("\n").map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1].startsWith(fence) && !marker[2].trim()) fence = "";
      return line;
    }
    if (fence) return line;
    // A resource title can itself contain brackets, as in Rust's #[tool].
    return line.replace(
      /(`+).*?\1|(!?\[(?:[^\[\]\n]|\[[^\[\]\n]*\])*\]\()([^\s)]+)((?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\))/g,
      (original, code, start, url, end) =>
        code ? original : start + localTarget(url, start.startsWith("!"), project) + end,
    );
  });
  return lines.join("\n");
}

function summaryFrom(body: string): string {
  const section = parseBody(body)[0];
  const paragraph = section?.blocks?.find((block) => block.type === "paragraph");
  if (paragraph?.type !== "paragraph") return "";
  return paragraph.text
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*|__|`+|\*|_)(.+?)\1/g, "$2")
    .replace(/\s+/g, " ").trim();
}

export function parseRfp(project: RfpProject, filename: string, input: string): Rfp {
  const slug = rfpSlug(project, filename);
  const lines = input.trim().replace(/\r\n?/g, "\n").split("\n");
  const title = /^#\s+(?:RFP|RFC)\s+(\d{4}):\s+(.+)$/i.exec(lines[0]);
  const number = filename.slice(0, 4);
  if (!title || title[1] !== number) {
    throw new Error("Expected an RFP heading matching " + filename);
  }

  const fields = new Map<string, string>();
  let i = 1;
  while (i < lines.length && !lines[i].trim()) i++;
  for (; i < lines.length; i++) {
    const field = /^[-*]\s+([^:]+):\s*(.*?)\s*$/.exec(lines[i]);
    if (!field) break;
    fields.set(field[1].trim().toLowerCase(), field[2]);
  }
  const bodyStart = lines.findIndex((line, index) => index >= i && /^##\s+/.test(line));
  const body = bodyStart === -1 ? "" : rewriteBody(lines.slice(bodyStart).join("\n"), project);
  const rawStatus = fields.get("status");
  const status = normalizeRfpStatus(rawStatus);
  if (rawStatus && !status) console.warn("Unknown RFP status " + rawStatus + " in " + project.project + "-" + filename.slice(0, -3) + ". Using Draft.");
  const author = fields.get("author")?.replace(/^@/, "");
  const created = isoDate(fields.get("created"));
  return {
    project: project.project,
    projectLabel: project.label,
    number,
    id: project.prefix + "-" + number,
    slug,
    storageSlug: project.project + "-" + filename.slice(0, -3),
    area: fields.get("area") || null,
    opens: isoDate(fields.get("opens")),
    closes: isoDate(fields.get("closes")),
    estBuild: fields.get("est. build")?.replace(/(\d)\s*-\s*(?=\d)/g, "$1–") || null,
    skills: [...new Set((fields.get("skills") ?? "").split(",").map(s => s.trim()).filter(Boolean))],
    history: [], proposals: [], proposalCount: 0, unblocks: [], decisionDate: null,
    title: title[2].trim(),
    status: status ?? "Draft",
    starter: fields.get("starter")?.toLowerCase() === "yes",
    author: author && !/^<.*>$/.test(author) ? author : null,
    created,
    updated: isoDate(fields.get("updated")) ?? created,
    decision: fields.get("decision") || null,
    dependsOn: dependencyIds(fields.get("depends on"), project),
    summary: summaryFrom(body),
    body,
    readMinutes: estimateReadingMinutes(body),
  };
}
