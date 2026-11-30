import assert from "node:assert/strict";
import test from "node:test";
import type { Comment } from "../src/lib/papers";
import { hasReplyAnchor, proposalReplyAnchors, readRfpBody } from "../src/lib/rfps/body";
import { repliesOnAnchor } from "../src/lib/rfps/replyFilter";

test("the numbered sections, questions and generated response share their reply target IDs", () => {
  const markdown = [
    "## Summary", "Intro", "### Private details", "~~~md", "## False heading", "- False item", "~~~",
    "## Open questions", "- First?", "- Second?", "", "1. Third?", "## Summary", "More",
    "## Q1", "Text", "## Respond", "Another section",
  ].join("\n");
  const { anchors, content } = readRfpBody(markdown, true);
  assert.deepEqual(anchors.map(a => [a.id, a.label]), [
    ["summary", "01 · Summary"], ["open-questions", "02 · Open questions"],
    ["q1", "Q1"], ["q2", "Q2"], ["q3", "Q3"], ["summary-2", "03 · Summary"],
    ["q1-2", "04 · Q1"], ["respond-2", "05 · Respond"], ["respond", "06 · How to respond"],
  ]);
  assert.deepEqual(content.flatMap(item => item.questions ?? []).map(q => q.text), ["First?", "Second?", "Third?"]);
  for (const id of [null, undefined, "q2", "respond", "summary-2"]) assert.equal(hasReplyAnchor(anchors, id), true);
  for (const id of ["q4", "", "private-details", "false-heading"]) assert.equal(hasReplyAnchor(anchors, id), false);
  assert.equal(hasReplyAnchor(readRfpBody(markdown).anchors, "respond"), false);
  assert.deepEqual(proposalReplyAnchors([{ id: "abc", title: "Build the tests" }]), [
    { id: "proposal-abc", label: "Proposal · Build the tests" },
  ]);
});

test("filtering counts and shows matching replies even if their parent is pinned elsewhere", () => {
  const entry: Comment = { id: "a", anchor: null, author: "Reader", handle: "reader", date: "2026-11-30", body: "One" };
  const children = [
    { ...entry, id: "b", anchor: "q1", parentId: "a" },
    { ...entry, id: "c", anchor: "q2", parentId: "a" },
  ];
  const roots = [{ ...entry, replies: children }, { ...entry, id: "d", anchor: "q1" }];
  const onQuestion = repliesOnAnchor(roots, "q1");
  assert.deepEqual(onQuestion.map(c => c.id), ["b", "d"]);
  assert.equal(onQuestion[0].parentId, "a");
  assert.deepEqual(roots[0].replies, children);
  assert.deepEqual(repliesOnAnchor(roots, "no-matches"), []);
});
