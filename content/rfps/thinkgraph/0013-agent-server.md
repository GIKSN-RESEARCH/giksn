# RFP 0013: The agent server

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Server
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-06-07
- Est. build: 5-6 weeks
- Skills: Rust, axum, Postgres, OpenAPI
- Discussion:
- Decision:
- Depends on: RFP 0005, RFP 0006, RFP 0007, RFP 0008, RFP 0012

## Summary

ThinkGraph Server runs compiled graphs as a production HTTP service: assistants, threads, runs, crons and the store, backed by a durable task queue, with resumable streams and webhooks.

ThinkGraph Server runs compiled graphs as a production HTTP service. It manages:
- assistants, threads, runs, scheduled runs (crons) and the memory store
- a durable task queue for background and long-running work
- resumable streams
- concurrency policies for threads that receive new input mid-run
- webhooks and authentication hooks

It is a single binary plus Postgres. Its API is published as an OpenAPI spec.

## Why this matters

Running agents in production is mostly infrastructure:
- queueing work so long runs survive deploys
- letting clients reconnect to a stream
- deciding what happens when a user sends a second message before the first finishes
- scheduling recurring runs
- securing it all

Every team that ships agents rebuilds this. One well-tested server, with an open API, means a graph written with ThinkGraph is deployable as soon as it compiles. Any frontend or debugger can talk to it.

## Proposed design

```mermaid
%% caption: Server architecture
flowchart LR
  CL[Clients and Studio] --> API[HTTP API: OpenAPI]
  API --> Q[(Durable task queue in Postgres)]
  Q --> W1[Worker]
  Q --> W2[Worker]
  W1 --> G[Compiled graphs]
  W2 --> G
  G --> CP[(Checkpoints)]
  G --> ST[(Store)]
  W1 --> EV[(Run event log)]
  EV --> API
  API --> WH[Webhooks]
```

### API resources

| Resource | What it is | Key endpoints |
| --- | --- | --- |
| Assistant | A registered graph plus configuration (model, prompts, tools), versioned | create, update, list versions, get graph schema |
| Thread | A conversation with its checkpoints, state, metadata and status (idle, busy, interrupted, error) | create, get state, get history, update state, copy, delete |
| Run | One execution on a thread | create and stream, create and wait, create in the background, join, cancel, list |
| Cron | A schedule that creates runs | create, list, delete |
| Store | The memory store (RFP 0012) | put, get, search, delete, list namespaces |

Stateless runs, which use no thread, are supported for one-off calls.

### Durable task queue

Every run is first written as a task in Postgres. Workers claim tasks with `SELECT ... FOR UPDATE SKIP LOCKED`, renew a lease while running and release it when done.
- If a worker dies, its lease expires and another worker resumes the run from the last checkpoint.
- Background runs, crons and retries all use the same queue.
- No separate message broker is required.

### Resumable streams

Stream events for a run are written to an event log with sequence numbers. Clients can join an existing run's stream, or reconnect with `Last-Event-ID` and receive missed events. The log is kept for a configurable window after the run ends.

### Concurrency on a thread

When a new run arrives for a thread that is already busy, the policy chosen per request decides what happens:

- `reject`: refuse the new run
- `enqueue`: run it after the current one
- `interrupt`: stop the current run at its next step boundary, keep its progress and start the new one
- `rollback`: stop the current run, discard its progress and start the new one

### Webhooks and hooks

- **Webhooks:** runs can call a webhook on completion, failure or interruption, signed with HMAC.
- **Authentication:** handled by a pluggable `AuthHandler`. It authenticates each request and returns an identity whose filters are applied to every resource, so users only see their own threads. API keys and JWT verification ship built in.
- **Custom routes:** an app can mount its own routes alongside the standard API in the same binary.

### Packaging

A ThinkGraph app is a Rust binary crate. Graphs are registered with a macro:

```rust
thinkgraph::serve! {
    graphs: { "researcher" => researcher::graph, "support" => support::graph },
    store: postgres,
}
```

Configuration comes from `thinkgraph.toml` and environment variables. The binary runs the API and the workers. They can scale separately by running the same binary in API-only or worker-only mode.

### API description

The OpenAPI document is generated from the server's types, published with each release and checked into `spec/` (RFP 0020). Rust and TypeScript clients are generated from it, and the Go client follows with the Go implementation.

## What we need built

### Must have

- **Resources.** Assistants, threads and runs over HTTP, published as an OpenAPI document.
- **Durable task queue.** Runs survive worker crashes and are picked up again exactly once.
- **Resumable streams.** A client can reconnect and continue a run's stream from the last event it saw.
- **Concurrency on a thread.** Reject, enqueue, interrupt or roll back when a second run arrives on a busy thread.

### Nice to have

- Crons
- Webhooks on run completion
- A container image and a single-binary build

## How it will be verified

- **Crash tests:** kill workers mid-run under load, and verify every run completes exactly once from its last checkpoint.
- **A test for each concurrency policy**, with overlapping runs on one thread.
- **Stream tests:** reconnect at random points and verify a gap-free sequence.
- **Auth tests:** one identity can't read, list or modify another identity's threads, runs or store items.
- **Load test:** throughput and p99 latency for creating and streaming runs on stated hardware, published with each release.
- **Contract tests:** the generated clients pass the API test suite against the server.

## Alternatives considered

- **A message broker such as Redis or NATS for the queue.** Fast, but it adds a second stateful system to run. Postgres already holds the checkpoints and handles the expected throughput. A broker can come later behind the same queue trait if needed.
- **gRPC instead of HTTP and SSE.** Efficient, but browsers and most frontends need HTTP and SSE anyway.
- **Library only, no server.** Teams would rebuild queueing, streaming and concurrency themselves, which is the work this RFP exists to remove.

## Open questions

- Should the server support SQLite for single-node deployments, or require Postgres from the start?
- Should a run's event log live in Postgres too, or in a separate store when volume grows?

## Resources

- [RFP 0005: The graph runtime](0005-graph-runtime.md)
- [RFP 0006: Checkpointing, persistence and time travel](0006-checkpointing.md)
- [RFP 0007: Interrupts and human in the loop](0007-interrupts.md)
- [RFP 0008: Streaming](0008-streaming.md)
- [RFP 0012: Long-term memory store](0012-memory-store.md)
- [RFP 0014: CLI and project layout](0014-cli.md)
- [RFP 0015: Model Context Protocol support](0015-mcp.md)
- [RFP 0016: ThinkGraph Studio: the visual debugger](0016-studio.md)
- [RFP 0020: The language-neutral spec and ThinkGraph for Go](0020-spec-and-go.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
