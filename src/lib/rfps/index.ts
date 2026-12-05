import type { Rfp } from "./types";

export { getRfp, getRfps } from "../../db/rfps";

export function getRfpRelations(rfp: Rfp, all: Rfp[]) {
  // Scheduled work spans projects. Keep undated designs in project order.
  const siblings = rfp.closes
    ? all.filter(entry => entry.closes).sort((a, b) =>
        a.closes!.localeCompare(b.closes!) || a.number.localeCompare(b.number) || a.id.localeCompare(b.id))
    : all.filter(entry => !entry.closes && entry.project === rfp.project)
        .sort((a, b) => a.number.localeCompare(b.number));
  const index = siblings.findIndex((entry) => entry.id === rfp.id);
  return {
    previous: index > 0 ? siblings[index - 1] : undefined,
    next: index >= 0 ? siblings[index + 1] : undefined,
    dependencies: all.filter((entry) => rfp.dependsOn.includes(entry.id)),
    dependents: all.filter((entry) => entry.dependsOn.includes(rfp.id)),
  };
}
