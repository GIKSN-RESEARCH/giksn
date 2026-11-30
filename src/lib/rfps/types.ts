export const RFP_PROJECTS = [
  { project: "thinkgraph", label: "ThinkGraph", prefix: "TG" },
  { project: "inference", label: "Inference engine", prefix: "IE" },
] as const;

export type RfpProject = (typeof RFP_PROJECTS)[number];

export const RFP_STATUSES = [
  "Draft",
  "Final comment period",
  "Accepted",
  "Rejected",
] as const;

export type RfpStatus = (typeof RFP_STATUSES)[number];

export function rfpStatusLabel(status: RfpStatus, starter = false): string {
  return starter && status === "Draft" ? "Starter draft" : status;
}

export interface Rfp {
  project: RfpProject["project"];
  projectLabel: string;
  number: string;
  id: string;
  slug: string;
  title: string;
  status: RfpStatus;
  starter: boolean;
  author: string | null;
  created: string | null;
  updated: string | null;
  decision: string | null;
  dependsOn: string[];
  summary: string;
  body: string;
  readMinutes: number;
}
