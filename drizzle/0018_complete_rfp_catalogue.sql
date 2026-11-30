-- Publish the remaining launch catalogue once. The dashboard owns future edits.
DO $catalogue$
DECLARE
  entry record;
  storage_key text;
  public_address text;
  publish boolean;
BEGIN
  -- Take the same lock as dashboard catalogue edits while assigning numbers and URLs.
  LOCK TABLE rfps IN SHARE ROW EXCLUSIVE MODE;

  FOR entry IN
    WITH reserved(number) AS (
      VALUES ('0003'), ('0004'), ('0010'), ('0011'), ('0012'), ('0013'),
             ('0014'), ('0015'), ('0017'), ('0018'), ('0019'), ('0020')
    )
    SELECT number, 'tg-' || number AS base, NULL::text AS prerequisite,
           format($proposal$# RFP %1$s: Title pending (TG-%1$s)

- Status: Draft

## Summary

This reference is reserved. The title and design are pending.$proposal$, number) AS markdown
    FROM reserved
    UNION ALL VALUES
      ('0005', 'retrieval', NULL, $proposal$# RFP 0005: Retrieval

- Status: Draft

## Summary

The design for TG-0005 is pending.$proposal$),
      ('0006', 'graph-runtime', '0001', $proposal$# RFP 0006: The graph runtime
- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Runtime
- Opens: 2026-11-30
- Created: 2026-11-30
- Closes: 2026-12-21
- Est. build: 4-6 weeks
- Skills: Rust, async, proc macros, property tests
- Depends on: TG-0001

## Summary

ThinkGraph needs a runtime for graphs with explicit state. This design proposes a sequence of steps that can be saved and resumed after a crash or a human decision.

## Why this matters

An explicit step boundary gives a runtime a place to checkpoint progress without asking each node to save its own state.

## Proposed design

### State

Each field declares how concurrent updates merge.

```rust title=state.rs
#[derive(State, Clone)]
struct Research {
    messages: Vec<Message>,
    sources: Vec<String>,
}
```

| Reducer | Merges by |
| --- | --- |
| Replace | Last write wins |
| Append | Preserve the order of writes |

### Execution in supersteps

Every step would run its nodes against one snapshot before merging their writes.

```mermaid
%% caption: The superstep cycle
flowchart LR
    A[Read snapshot] --> B[Run nodes]
    B --> C[Merge writes]:::accent
    C --> D[Next step]
```

> **Guarantee.** A node should never see another node’s partial writes from the same step.

## What we need built

### Must have

- **State derive.** Generate a typed update for every state field.
- **Superstep executor.** Merge pending writes in a deterministic order.

### Nice to have

- Subgraphs with input and output mapping.

## How it will be verified

- **Determinism.** Compare results across worker counts.
- **Failure injection.** Verify retries skip completed nodes.

## Alternatives considered

Applying writes as nodes finish would reduce latency but make replay depend on timing.

## Open questions

- How should updates handle nested structs with their own reducers?
- Should a node running alone be allowed to take mutable state?

## Resources

- [Typed messages between graph nodes](0001-typed-messages.md)$proposal$),
      ('0007', 'checkpointing-and-durable-state', '0006', $proposal$# RFP 0007: Checkpointing and durable state

- Status: Draft
- Area: Checkpoint
- Skills: Rust, Postgres, SQLite, serde
- Depends on: TG-0006

## Summary

This draft covers saving a checkpoint after each superstep, preserving pending writes and resuming a thread after a crash. The full design is pending.$proposal$),
      ('0008', 'interrupts', '0006', $proposal$# RFP 0008: Interrupts

- Status: Draft
- Depends on: TG-0006

## Summary

The design for TG-0008 is pending.$proposal$),
      ('0009', 'streaming', '0006', $proposal$# RFP 0009: Streaming

- Status: Draft
- Depends on: TG-0006

## Summary

The design for TG-0009 is pending.$proposal$),
      ('0016', 'lens-traces-datasets-and-evals', '0015', $proposal$# RFP 0016: Lens: traces, datasets and evals

- Status: Draft
- Area: Lens
- Skills: Rust, OpenTelemetry, ClickHouse
- Depends on: TG-0015

## Summary

This draft covers trace storage, datasets built from runs and evaluators that score them. The full design is pending.$proposal$)
    ORDER BY 1
  LOOP
    IF EXISTS (SELECT FROM rfps WHERE project = 'thinkgraph' AND left(filename, 4) = entry.number) THEN
      CONTINUE;
    END IF;

    publish := true;
    IF entry.prerequisite IS NOT NULL THEN
      SELECT listed INTO publish FROM rfps
        WHERE project = 'thinkgraph' AND left(filename, 4) = entry.prerequisite;
      IF NOT FOUND THEN
        CONTINUE;
      END IF;
    END IF;

    storage_key := 'thinkgraph-' || entry.number || '-' || entry.base;
    -- Keep previously assigned addresses on their existing records.
    SELECT candidate INTO public_address
    FROM unnest(ARRAY[entry.base, 'thinkgraph-' || entry.base, storage_key])
      WITH ORDINALITY AS addresses(candidate, priority)
    WHERE NOT EXISTS (SELECT FROM rfps WHERE public_slug = candidate)
    ORDER BY priority LIMIT 1;
    IF public_address IS NOT NULL THEN
      INSERT INTO rfps (slug, public_slug, project, filename, markdown, listed)
      VALUES (storage_key, public_address, 'thinkgraph', entry.number || '-' || entry.base || '.md',
              entry.markdown, publish);
    END IF;
  END LOOP;

  -- Correct only the sample byline in an existing graph runtime header. Increment
  -- its revision so a previously opened editor cannot restore the placeholder.
  UPDATE rfps
  SET markdown = regexp_replace(markdown, '(?n)^(- Author: )@preview-editor(\r?)$', '\1@siddharthmanjul\2'),
      revision = revision + 1
  WHERE slug = 'thinkgraph-0006-graph-runtime'
    AND split_part(markdown, E'\n## ', 1) ~ '(?n)^- Author: @preview-editor\r?$';
END
$catalogue$;
