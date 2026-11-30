CREATE TABLE "rfps" (
  "slug" text PRIMARY KEY,
  "project" text NOT NULL,
  "filename" text NOT NULL,
  "markdown" text NOT NULL,
  "listed" boolean NOT NULL DEFAULT false,
  "revision" integer NOT NULL DEFAULT 1,
  CONSTRAINT "rfps_project_check" CHECK ("project" IN ('thinkgraph', 'inference')),
  CONSTRAINT "rfps_filename_check" CHECK ("filename" ~ '^[0-9]{4}-[a-z0-9]+(-[a-z0-9]+)*[.]md$'),
  CONSTRAINT "rfps_slug_check" CHECK ("slug" = "project" || '-' || left("filename", -3)),
  CONSTRAINT "rfps_revision_check" CHECK ("revision" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "rfps_project_number_uniq" ON "rfps" ("project", left("filename", 4));
--> statement-breakpoint
-- Seed public starter drafts once. All subsequent edits happen in the admin panel.
INSERT INTO "rfps" ("slug", "project", "filename", "listed", "markdown") VALUES
('inference-0001-cpu-forward-pass', 'inference', '0001-cpu-forward-pass.md', true, $proposal$# RFP 0001: A CPU reference for the forward pass

- Status: Draft
- Starter: yes
- Created: 2026-11-30

## Summary

Before moving a Qwen3 forward pass onto the GPU, we propose a small CPU reference in Rust. It would let us compare intermediate tensors and locate the first layer where two implementations disagree.

## Comparison points

For one fixed set of weights and input token IDs, the reference would record selected tensors in a stable order. A second implementation could then compare its outputs one stage at a time.

```mermaid
flowchart LR
    Input[Token IDs] --> Embed[Embedding]
    Embed --> Block[Decoder blocks]
    Block --> Output[Logits]
```

| Stage | Values to compare |
| --- | --- |
| Embedding | The vector for each input token |
| Decoder block | The hidden state after the block |
| Output | The logits for the next token |

### Acceptance check

A test would run the same short prompt twice with fixed weights and compare each recorded shape and value. Reviewers would choose a numerical tolerance for the reference dtype before comparing a GPU implementation.

## Open question

Should the smallest test fixture use hand-checked weights, or a slice of a published checkpoint? A hand-checked fixture would be easier to debug. A checkpoint slice would better reflect the ranges we expect in a real model.
$proposal$),
('thinkgraph-0001-typed-messages', 'thinkgraph', '0001-typed-messages.md', true, $proposal$# RFP 0001: Typed messages between graph nodes

- Status: Draft
- Starter: yes
- Created: 2026-11-30

## Summary

A ThinkGraph node needs to tell the next node whether it produced text, requested a tool or returned a tool result. This draft proposes a Rust message type that makes those three cases explicit.

## Message boundary

Consider two tool calls in the same turn. If both return plain text, the next node has to guess which result belongs to which call. The proposed interface would give each call an identifier and require the result to carry that identifier back.

```mermaid
flowchart LR
    Node[Graph node] -->|Tool call| Tool[Tool runner]
    Tool -->|Tool result| Next[Next node]
```

| Message | Required fields | What a reader can recover |
| --- | --- | --- |
| Text | Content | The text a node produced |
| Tool call | Call ID, tool name, arguments | Which tool the node requested |
| Tool result | Call ID, outcome | Which request the result answers |

### Sketch in Rust

```rust
enum Message {
    Text(String),
    ToolCall { id: CallId, name: String, args: Value },
    ToolResult { id: CallId, outcome: Result<Value, ToolError> },
}
```

The names above are proposed API names. One open question is whether tools should accept a common value type or declare a typed argument structure at registration.

## How to check it

A first test would issue two calls to the same tool, then return their results in reverse order. Each result should still match its own request. A second test would encode a failed call and check that a reader can distinguish the error from a successful tool that returned an empty string.

> **Note** Persistence and recovery belong in the [checkpoint proposal](0002-checkpoints.md).
$proposal$),
('thinkgraph-0002-checkpoints', 'thinkgraph', '0002-checkpoints.md', true, $proposal$# RFP 0002: Checkpoints between graph steps

- Status: Draft
- Starter: yes
- Created: 2026-11-30
- Depends on: RFP 0001

## Summary

A run might stop after one graph node finishes and before the next starts. This draft proposes a checkpoint that records the completed step, its messages and the next node so a caller can resume the run.

## What to save

The proposed record would hold a run identifier, a step number, the next node and the [typed messages](0001-typed-messages.md) produced by the completed step. A reader should be able to load one complete record without having to assemble pieces from separate writes.

### Tool calls in flight

Suppose a tool sends an email just before the process stops. Replaying the call could send it twice. The checkpoint would need to distinguish a recorded tool result from an outstanding call whose outcome the runtime cannot know.

## How to check it

Stop a two-node run immediately after the first checkpoint. On restart, verify that the second node receives the original messages and that the first node does not run again. Repeat with a pending tool call and inspect what the caller sees before deciding whether to retry it.
$proposal$)
;
--> statement-breakpoint
-- Existing file-era conversations retain their slugs, including any previously unpublished
-- proposals. New replies must reference a catalogue entry.
ALTER TABLE "comments" ADD CONSTRAINT "comments_rfp_slug_rfps_slug_fk"
  FOREIGN KEY ("rfp_slug") REFERENCES "rfps" ("slug") ON DELETE RESTRICT NOT VALID;
