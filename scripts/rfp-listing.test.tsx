import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RfpStats } from "../src/components/rfps/RfpStats";
import { RfpPagination } from "../src/components/rfps/RfpPagination";
import { parseRfp } from "../src/lib/rfps/parse";
import { RFP_PROJECTS } from "../src/lib/rfps/types";
import { filterRfps, listingHref, paginationRange, windowText } from "../src/lib/rfps/listing";

const base = parseRfp(RFP_PROJECTS[0], "0001-sample.md", "# RFP 0001: Sample\n\n## Summary\n\nA test.");
const filters = { project: "", status: "", sort: "closing" } as const;

test("listing window text reflects review status and inclusive date boundaries", () => {
  const today = "2026-12-09";
  const rfp = { ...base, closes: today, updated: "2026-12-10", decisionDate: "2026-12-07" };
  assert.equal(windowText(rfp, today), "Comments open");
  assert.equal(windowText({ ...rfp, status: "Open for proposals" }, today), "Closes Dec 9");
  assert.equal(windowText({ ...rfp, status: "Open for proposals" }, "2026-12-10"), "Proposals closed Dec 9");
  assert.equal(windowText({ ...rfp, status: "Open for proposals", opens: "2026-12-08" }, "2026-12-07"), "Opens Dec 8 · Closes Dec 9");
  assert.equal(windowText({ ...rfp, status: "Open for proposals", opens: "2026-12-08", closes: null }, "2026-12-07"), "Opens Dec 8");
  assert.equal(windowText({ ...rfp, status: "Open for proposals", closes: null }, today), "Proposals open");
  assert.equal(windowText({ ...rfp, status: "Final comment" }, today), "Decision Dec 9");
  assert.equal(windowText({ ...rfp, status: "Final comment", closes: null }, today), null);
  assert.equal(windowText({ ...rfp, status: "Accepted" }, today), "Accepted Dec 7");
  assert.equal(windowText({ ...rfp, status: "Closed", decisionDate: null }, today), "Closed Dec 10");
});

test("pagination renders one, seven and twenty page ranges at start, middle and end", () => {
  assert.deepEqual(paginationRange(1, 1), [1]);
  assert.deepEqual(paginationRange(4, 7), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(paginationRange(1, 20), [1, 2, "…", 20]);
  assert.deepEqual(paginationRange(10, 20), [1, "…", 9, 10, 11, "…", 20]);
  assert.deepEqual(paginationRange(20, 20), [1, "…", 19, 20]);
  assert.equal(renderToStaticMarkup(<RfpPagination filters={filters} page={1} total={1} />), "");
  const html = renderToStaticMarkup(<RfpPagination filters={filters} page={1} total={20} />);
  assert.match(html, /aria-current="page"/);
  assert.match(html, /aria-disabled="true"/);
  assert.match(html, /Page 1 of 20 · 10 per page/);
});

test("filtered counts span every page and URL changes reset pagination", () => {
  const all = Array.from({ length: 12 }, (_, index) => {
    const number = String(index + 1).padStart(4, "0");
    return { ...base, number, id: "TG-" + number };
  });
  all[10] = { ...all[10], status: "Open for proposals", closes: null };
  all[11] = { ...all[11], status: "Open for proposals", closes: "2026-11-30" };
  const first = filterRfps(all, {});
  assert.equal(first.count, 12);
  assert.equal(first.rows.length, 10);
  assert.deepEqual(first.rows.slice(0, 3).map((r) => r.id), ["TG-0012", "TG-0011", "TG-0001"]);
  const second = filterRfps(all, { sort: "number", page: "200" });
  assert.equal(second.page, 2);
  assert.deepEqual(second.rows.map((r) => r.id), ["TG-0011", "TG-0012"]);
  assert.equal(filterRfps(all, { page: "-2" }).page, 1);
  assert.equal(filterRfps(all, { status: "open-for-proposals" }).count, 2);
  assert.equal(listingHref({ ...filters, project: "thinkgraph" }), "/rfps?project=thinkgraph");
  assert.equal(listingHref({ ...filters, status: "draft", sort: "updated" }, 2), "/rfps?status=draft&sort=updated&page=2");
});

test("the four-cell statistics strip totals proposals and keeps labels on one line", () => {
  const html = renderToStaticMarkup(<RfpStats rfps={[
    { status: "Draft", proposalCount: 2 }, { status: "Open for proposals", proposalCount: 3 },
    { status: "Accepted", proposalCount: 0 },
  ]} />);
  assert.equal((html.match(/<dt class="whitespace-nowrap/g) ?? []).length, 4);
  assert.match(html, /RFPs<\/dt><dd[^>]+>3</);
  assert.match(html, /Open<\/dt><dd[^>]+text-accent-deep[^>]+>1</);
  assert.match(html, /Accepted<\/dt><dd[^>]+>1</);
  assert.match(html, /Proposals<\/dt><dd[^>]+>5</);
});
