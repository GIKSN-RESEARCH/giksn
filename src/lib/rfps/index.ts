import type { Rfp } from "./types";

export { getRfp, getRfps } from "../../db/rfps";

export function getRfpRelations(rfp: Rfp, all: Rfp[]) {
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
