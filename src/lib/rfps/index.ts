import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { isRfpFilename, parseRfp } from "./parse";
import { RFP_PROJECTS, type Rfp } from "./types";

function catalogueDirectory(): string {
  if (process.env.RFP_PREVIEW_FIXTURES === "1" && !process.env.VERCEL) {
    return path.join(process.cwd(), "e2e", "fixtures", "rfps");
  }
  return path.join(process.cwd(), "content", "rfps");
}

export function getRfps(root = catalogueDirectory()): Rfp[] {
  const proposals: Rfp[] = [];
  for (const project of RFP_PROJECTS) {
    const directory = path.join(root, project.project);
    let files: string[];
    try {
      files = readdirSync(directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    for (const file of files.filter(isRfpFilename).sort()) {
      const markdown = readFileSync(path.join(directory, file), "utf8");
      proposals.push(parseRfp(project, file, markdown));
    }
  }

  const ids = new Set<string>();
  for (const rfp of proposals) {
    if (ids.has(rfp.id)) throw new Error("Duplicate RFP number: " + rfp.id);
    ids.add(rfp.id);
  }
  for (const rfp of proposals) {
    for (const dependency of rfp.dependsOn) {
      if (dependency === rfp.id || !ids.has(dependency)) {
        throw new Error("Invalid dependency " + dependency + " in " + rfp.id);
      }
    }
  }
  return proposals.sort((a, b) => a.number.localeCompare(b.number) || a.id.localeCompare(b.id));
}

export function getRfp(slug: string): Rfp | undefined {
  return getRfps().find((rfp) => rfp.slug === slug);
}

export function getRfpRelations(rfp: Rfp, all = getRfps()) {
  const siblings = all.filter((entry) => entry.project === rfp.project)
    .sort((a, b) => a.number.localeCompare(b.number));
  const index = siblings.findIndex((entry) => entry.id === rfp.id);
  return {
    previous: index > 0 ? siblings[index - 1] : undefined,
    next: index >= 0 ? siblings[index + 1] : undefined,
    dependencies: all.filter((entry) => rfp.dependsOn.includes(entry.id)),
    dependents: all.filter((entry) => entry.dependsOn.includes(rfp.id)),
  };
}
