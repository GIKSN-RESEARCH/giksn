export const RFP_PROJECTS = [
  { project: "thinkgraph", label: "ThinkGraph", prefix: "TG" },
  { project: "inference", label: "Inference engine", prefix: "IE" },
] as const;

export type RfpProject = (typeof RFP_PROJECTS)[number];

export const RFP_STATUSES = [
  "Draft",
  "Open for proposals",
  "Final comment",
  "Accepted",
  "Closed",
] as const;

export type RfpStatus = (typeof RFP_STATUSES)[number];

export function rfpStatusLabel(status: RfpStatus, starter = false): string {
  return starter && status === "Draft" ? "Starter draft" : status;
}

export function normalizeRfpStatus(value?: string) {
  const status = value?.trim().toLowerCase();
  if (status === "final comment period") return "Final comment";
  if (status === "rejected") return "Closed";
  return RFP_STATUSES.find(option => option.toLowerCase() === status);
}

export function proposalWindowState(rfp: Pick<Rfp, "status" | "opens" | "closes">, today = new Date().toISOString().slice(0, 10)) {
  if (rfp.status !== "Open for proposals") return "unavailable";
  if (rfp.closes && rfp.closes < today) return "closed";
  if (rfp.opens && rfp.opens > today) return "upcoming";
  return "open";
}

export const PROPOSAL_STATES = ["New", "In review", "Accepted", "Declined"] as const;
export type ProposalState = (typeof PROPOSAL_STATES)[number];
export interface RfpProposal {
  id: string;
  author: string;
  title: string;
  scope: string;
  approach: string;
  availability: string;
  milestones: string;
  verification: string;
  createdAt: string;
  state: ProposalState;
  replies: number;
}

export interface Rfp {
  project: RfpProject["project"];
  projectLabel: string;
  number: string;
  id: string;
  slug: string;
  storageSlug: string;
  title: string;
  status: RfpStatus;
  area: string | null;
  opens: string | null;
  closes: string | null;
  estBuild: string | null;
  skills: string[];
  unblocks: string[];
  decisionDate: string | null;
  history: {date: string; message: string}[];
  proposals: RfpProposal[];
  proposalCount: number;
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
