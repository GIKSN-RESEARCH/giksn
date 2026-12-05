import { shortDate } from "../papers";
import { proposalWindowState, RFP_PROJECTS, RFP_STATUSES, type Rfp, type RfpStatus } from "./types";

export const RFP_PAGE_SIZE = 10;
export const RFP_SORTS = [
  { value: "closing", label: "Closing date" },
  { value: "number", label: "Number" },
  { value: "updated", label: "Recently updated" },
] as const;

export type ListingQuery = Partial<Record<"project" | "status" | "sort" | "page", string | string[]>>;
export type RfpFilters = { project: string; status: string; sort: (typeof RFP_SORTS)[number]["value"] };

export function statusParam(status: RfpStatus) {
  return status.toLowerCase().replaceAll(" ", "-");
}

export function listingHref(filters: RfpFilters, page = 1) {
  const params = new URLSearchParams();
  if (filters.project) params.set("project", filters.project);
  if (filters.status) params.set("status", filters.status);
  if (filters.sort !== "closing") params.set("sort", filters.sort);
  if (page > 1) params.set("page", String(page));
  return params.size ? "/rfps?" + params : "/rfps";
}

export function windowText(rfp: Pick<Rfp, "status" | "opens" | "closes" | "updated" | "decisionDate">, today?: string) {
  switch (rfp.status) {
    case "Draft": return "Comments open";
    case "Open for proposals": {
      const state = proposalWindowState(rfp, today);
      if (state === "upcoming" && rfp.opens) {
        const opens = "Opens " + shortDate(rfp.opens);
        return rfp.closes ? opens + " · Closes " + shortDate(rfp.closes) : opens;
      }
      if (!rfp.closes) return "Proposals open";
      return (state === "closed" ? "Proposals closed " : "Closes ") + shortDate(rfp.closes);
    }
    case "Final comment": return rfp.closes ? "Decision " + shortDate(rfp.closes) : null;
    case "Closed":
    case "Accepted": {
      const date = rfp.decisionDate ?? rfp.updated;
      return date ? rfp.status + " " + shortDate(date) : rfp.status;
    }
  }
}

export function paginationRange(page: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const visible = [...new Set([1, page - 1, page, page + 1, total])]
    .filter((value) => value >= 1 && value <= total).sort((a, b) => a - b);
  return visible.flatMap<number | "…">((value, index) =>
    index > 0 && value > visible[index - 1] + 1 ? ["…", value] : [value],
  );
}

export function filterRfps(all: Rfp[], query: ListingQuery) {
  const project = RFP_PROJECTS.find((p) => p.project === query.project)?.project ?? "";
  // Links shared before "Final comment period" and "Rejected" were renamed still work.
  const statusKey = query.status === "final-comment-period" ? "final-comment" : query.status === "rejected" ? "closed" : query.status;
  const status = RFP_STATUSES.find((s) => statusParam(s) === statusKey);
  const sort = RFP_SORTS.find((s) => s.value === query.sort)?.value ?? "closing";
  const rows = all.filter((rfp) => (!project || rfp.project === project) && (!status || rfp.status === status));
  rows.sort((a, b) => {
    let order = 0;
    if (sort === "closing") {
      const aOpen = a.status === "Open for proposals";
      const bOpen = b.status === "Open for proposals";
      order = Number(bOpen) - Number(aOpen);
      if (aOpen && bOpen) order = (a.closes ?? "9999-99-99").localeCompare(b.closes ?? "9999-99-99");
    }
    if (sort === "updated") order = (b.updated ?? "").localeCompare(a.updated ?? "");
    return order || a.number.localeCompare(b.number) || a.id.localeCompare(b.id);
  });
  const totalPages = Math.max(1, Math.ceil(rows.length / RFP_PAGE_SIZE));
  const requestedPage = typeof query.page === "string" && /^\d+$/.test(query.page) ? Number(query.page) : 1;
  const page = Math.min(totalPages, Math.max(1, requestedPage));
  const start = (page - 1) * RFP_PAGE_SIZE;
  return {
    filters: { project, status: status ? statusParam(status) : "", sort },
    count: rows.length, rows: rows.slice(start, start + RFP_PAGE_SIZE), page, start, totalPages,
  };
}
