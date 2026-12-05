# RFP 0006: Checkpointing, persistence and time travel

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Checkpoint
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-03-01
- Est. build: 3-4 weeks
- Skills: Rust, SQLite, Postgres, serde
- Discussion:
- Decision:
- Depends on: RFP 0005

## Summary

Durable state: a checkpoint saved after every superstep, pending writes from failed steps, resuming a thread after a crash, time travel to any past step and forking from it. Ships with in-memory, SQLite and Postgres backends.

This RFP defines:
- the checkpoint record
- the `CheckpointSaver` trait and its first-party backends (in-memory, SQLite and Postgres)
- how runs resume after a crash
- how users go back in time and fork a run from any earlier checkpoint
- how saved state survives changes to the state type

## Why this matters

Durability is the main reason to use ThinkGraph over a plain loop. Agents that run for minutes or hours, wait days for a human, or survive a deploy all depend on a checkpoint format that is complete, compact and stable over time. Time travel is also the most useful debugging tool for agents: seeing exactly what the state was at step 7, changing one thing and running again.

## Proposed design

```mermaid
%% caption: Checkpoints along one thread, with a fork
flowchart LR
  S0[Checkpoint 0: input] --> S1[Checkpoint 1]
  S1 --> S2[Checkpoint 2]
  S2 --> S3[Checkpoint 3: latest]
  S1 -. fork with edited state .-> F2[Checkpoint 2b]
  F2 --> F3[Checkpoint 3b]
  S3 --> SV[(Saver: memory, SQLite or Postgres)]
  F3 --> SV
```

### The checkpoint record

```rust
pub struct Checkpoint {
    pub id: CheckpointId,          // UUIDv7: unique and time-sortable
    pub parent_id: Option<CheckpointId>,
    pub thread_id: String,
    pub namespace: String,         // "" for the root graph, "parent:node|child:node" for subgraphs
    pub created_at: DateTime<Utc>,
    pub schema_version: u32,
    pub state: serde_json::Value,  // channel values
    pub versions: ChannelVersions, // per-channel version counters
    pub versions_seen: NodeVersions, // what each node has already processed
    pub pending_writes: Vec<PendingWrite>,
    pub metadata: CheckpointMetadata, // source (input | loop | update | fork), step, writes, run id, custom
}
```

Channel versions and the versions each node has seen tell the runtime exactly which nodes still need to run when resuming. No re-execution guessing is needed.

### The saver trait

```rust
pub trait CheckpointSaver: Send + Sync {
    fn get<'a>(&'a self, cfg: &'a CheckpointRef) -> BoxFuture<'a, Result<Option<CheckpointTuple>>>;
    fn list<'a>(&'a self, thread: &'a str, filter: ListFilter) -> BoxStream<'a, Result<CheckpointTuple>>;
    fn put<'a>(&'a self, cp: Checkpoint) -> BoxFuture<'a, Result<CheckpointRef>>;
    fn put_writes<'a>(&'a self, at: &'a CheckpointRef, writes: Vec<PendingWrite>) -> BoxFuture<'a, Result<()>>;
    fn delete_thread<'a>(&'a self, thread: &'a str) -> BoxFuture<'a, Result<()>>;
}
```

- **Backends:** `MemorySaver` for tests, `SqliteSaver` for local and embedded use, and `PostgresSaver` for production.
- **Postgres** stores checkpoints and pending writes in separate tables. It writes large state values once per channel version rather than once per checkpoint, so long threads don't duplicate unchanged data.

### Serialization

The default format is JSON, because it is readable in a debugger, portable to Go and the same as the server's wire format. MessagePack is available as an option for large states. Binary content, such as images in messages, is stored once in a blob table and referenced by hash.

### Resuming

Invoking a graph with a `thread_id` that already has checkpoints continues from the latest one. If the last step failed or the process crashed:
- nodes whose writes are already saved don't run again
- the failed or interrupted nodes rerun

Node side effects outside the graph should therefore be idempotent, or wrapped in `task`s (RFP 0005), whose results are saved.

### Time travel and forking

- **`graph.get_state(thread)` and `graph.get_state_history(thread)`** return snapshots, each with the next nodes to run.
- **Invoking with a specific `checkpoint_id`** replays from that point. Steps before it are not re-executed.
- **`graph.update_state(at, update, as_node)`** writes a new checkpoint branching from `at`, as if `as_node` had produced the update. This is how Studio edits state and how humans correct an agent. The original history is never modified.

### Schema evolution

A state type declares its version: `#[state(version = 3)]`. Migrations are plain functions registered per version step, from `v1` to `v2` and from `v2` to `v3`. When an older checkpoint loads, it is migrated in memory and rewritten on the next save.
- **Additive changes:** new fields with defaults, as `#[serde(default)]`, need no migration.
- **Unknown versions:** a checkpoint from a newer version than the running code refuses to load, with a clear error.

### Retention

Savers support a retention policy: keep all checkpoints, keep the last N per thread or keep a time window. A compaction job prunes intermediate checkpoints while keeping each thread's latest and any checkpoints referenced by forks.

## What we need built

### Must have

- **Checkpoint record and saver trait.** The stored record, pending writes and the async saver interface.
- **Backends.** In-memory, SQLite and Postgres, all passing one shared test suite.
- **Resume.** Continue a thread from its latest checkpoint after a crash, rerunning only unfinished nodes.
- **Time travel and forking.** Read any past checkpoint and start a new branch from it with edited state.

### Nice to have

- Retention policies that prune old checkpoints
- Schema evolution tests that load checkpoints written by an older state type

## How it will be verified

- **Crash tests:** kill the process at random points in a long run, restart and verify the final state matches an uninterrupted run, with no completed node executed twice.
- **A backend conformance suite:** the same tests run against memory, SQLite and Postgres savers.
- **Migration tests:** checkpoints saved by v1 of a state type load correctly under v3.
- **Cross-language fixtures:** checkpoints written by Rust load in Go, and the reverse (RFP 0020).
- **Storage growth benchmark:** a 1,000-step thread where most channels are unchanged stays within a stated multiple of its final state size.

## Alternatives considered

- **Event sourcing only, storing writes and rebuilding state on load.** It is elegant, but loading long threads becomes slow and every reducer change risks a different rebuilt state. Snapshots plus pending writes give the same recovery with a constant-time load.
- **A binary format by default.** It is smaller, but checkpoints would become opaque in debugging and harder to share with the Go implementation.
- **Mutable history (editing past checkpoints).** It is simpler to build but destroys the audit trail. Forking keeps everything.

## Open questions

- Should blob storage for large binary content support object storage, such as S3, in the first release?
- Should the latest checkpoint be cached in memory per active thread to cut database reads on hot threads?

## Resources

- [RFP 0005: The graph runtime](0005-graph-runtime.md)
- [RFP 0007: Interrupts and human in the loop](0007-interrupts.md)
- [RFP 0013: The agent server](0013-agent-server.md)
- [RFP 0016: ThinkGraph Studio: the visual debugger](0016-studio.md)
- [RFP 0020: The language-neutral spec and ThinkGraph for Go](0020-spec-and-go.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
