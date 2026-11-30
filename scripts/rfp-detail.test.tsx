import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RfpNotice } from "../src/components/rfps/RfpNotice";
import { Proposals } from "../src/components/rfps/RfpProposals";
import { parseRfp } from "../src/lib/rfps/parse";
import { RFP_PROJECTS, RFP_STATUSES, type RfpProposal } from "../src/lib/rfps/types";

const design = parseRfp(RFP_PROJECTS[0], "0006-runtime.md", [
  "# RFP 0006: The graph runtime", "- Status: Open for proposals", "- Opens: 2026-11-30",
  "- Closes: 2026-12-21", "- Est. build: 4-6 weeks", "", "## Summary", "", "A proposed runtime.",
].join("\n"));

test("notices follow the review status and inclusive proposal dates", () => {
  for (const status of RFP_STATUSES) {
    const rfp = { ...design, status, decision: "Use typed state." };
    const html = renderToStaticMarkup(<RfpNotice rfp={rfp} buildAnchor="what-we-need-built" today="2026-12-21" />);
    assert.equal(html.includes('href="#respond"'), status === "Open for proposals");
    assert.equal(html.includes('href="#conversation"'), status !== "Closed" && status !== "Accepted");
    if (status === "Open for proposals") {
      assert.ok(html.includes('href="#what-we-need-built"'));
      assert.ok(html.includes("Open for proposals until December 21, 2026"));
      assert.ok(html.includes("4–6 weeks"));
      assert.ok(html.includes("grid-cols-2 sm:grid-cols-4"));
    }
    if (status === "Closed" || status === "Accepted") assert.ok(html.includes("Decision: Use typed state."));
  }
  const ended = renderToStaticMarkup(<RfpNotice rfp={design} today="2026-12-22" />);
  assert.ok(ended.includes("Proposals closed December 21, 2026") && !ended.includes('href="#respond"'));
  const future = renderToStaticMarkup(<RfpNotice rfp={design} today="2026-11-29" />);
  assert.ok(future.includes("Proposals open November 30, 2026") && !future.includes('href="#respond"'));
});

test("empty, single and multiple proposal lists preserve state, sort order and reply links", () => {
  const entry = (i: number): RfpProposal => ({
    id: String(i), title: "Proposal " + i, author: "Reader", scope: "Storage", approach: "Write types.",
    verification: "Run the suite.", availability: "One day", milestones: "Types, interfaces",
    state: i === 2 ? "In review" : "New", createdAt: "2026-12-0" + i, replies: 0,
  });
  assert.ok(renderToStaticMarkup(<Proposals rfp={design} />).includes("No proposals yet."));
  assert.equal(renderToStaticMarkup(<Proposals rfp={{ ...design, status: "Closed" }} />), "");
  for (const count of [1, 3]) {
    const proposals = Array.from({ length: count }, (_, i) => entry(i + 1));
    const html = renderToStaticMarkup(<Proposals rfp={{ ...design, proposals, proposalCount: count }} counts={{"proposal-1":2}} />);
    assert.equal(html.match(/<details>/g)?.length, count);
    assert.ok(html.includes('href="?on=proposal-1#conversation">2 replies'));
    assert.ok(html.includes("Types, interfaces"));
    if (count === 3) {
      assert.ok(html.indexOf("Proposal 3") < html.indexOf("Proposal 1"));
      assert.ok(html.includes("In review"));
    }
  }
});
