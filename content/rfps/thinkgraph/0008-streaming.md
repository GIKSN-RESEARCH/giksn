# RFP 0008: Streaming

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Streaming
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-03-29
- Est. build: 2-3 weeks
- Skills: Rust, async streams, server-sent events
- Discussion:
- Decision:
- Depends on: RFP 0005

## Summary

How a running graph reports progress while it works: the stream modes, the event model, custom events from inside nodes and tools, backpressure and cancellation, and the wire format the server will send.

This RFP defines how a running graph reports progress:
- the stream modes a caller can choose from
- the event type
- how events from subgraphs are labelled
- how custom progress events are written from nodes and tools
- the wire format used by the server

## Why this matters

A long-running agent that shows nothing until it finishes feels broken, even when it works. Different consumers need different views:
- **Chat interfaces:** tokens as they arrive.
- **Dashboards:** state after each step.
- **Debuggers:** everything.
- **Tool authors:** a way to report progress, like "fetched 30 of 100 pages".

One event model serves all of them, so every consumer of a run sees the same events.

## Proposed design

```mermaid
%% caption: Stream modes from one run
flowchart LR
  R[Running graph] --> V[values: full state after each step]
  R --> U[updates: each node's writes]
  R --> M[messages: model tokens as they arrive]
  R --> CU[custom: events written by nodes and tools]
  R --> DB[debug: tasks and checkpoints]
  V --> W[Wire format: server-sent events]
  U --> W
  M --> W
  CU --> W
  DB --> W
```

### Modes

```rust
pub enum StreamMode {
    Values,      // full state after each step
    Updates,     // each node's update, as it is applied
    Messages,    // model output token by token, with the node and run that produced it
    Custom,      // events written by nodes and tools
    Checkpoints, // each saved checkpoint
    Tasks,       // node start and finish, with inputs, results and errors
    Debug,       // all of the above, plus timing
}
```

Callers pick one or more: `graph.stream(input, &cfg, [StreamMode::Updates, StreamMode::Messages])`.

### Events

```rust
pub struct StreamEvent {
    pub mode: StreamMode,
    pub namespace: Vec<String>, // empty for the root graph, path of subgraph nodes otherwise
    pub run_id: RunId,
    pub step: u32,
    pub data: serde_json::Value, // typed per mode, see spec/schemas/stream-events.json
    pub ts: DateTime<Utc>,
}
```

- Typed accessors (`event.as_updates::<S>()`, `event.as_message_chunk()`) avoid hand-parsing.
- Events from subgraphs are included when `subgraphs: true` is set, labelled by namespace so a UI can show nested progress.

### Custom events

Nodes and tools get a writer from their context:

```rust
ctx.stream_writer().send(json!({ "stage": "fetch", "done": 30, "total": 100 }));
```

Writes are non-blocking. If nobody is listening, they are dropped at near-zero cost.

### Backpressure and cancellation

- **Backpressure:** each stream has a bounded buffer. When a slow consumer fills it, token events are coalesced (adjacent message chunks merge). Other events are never dropped. If the buffer stays full past a timeout, the stream ends with an error rather than silently losing data. The run itself continues, and its results are in the checkpoints.
- **Cancellation:** dropping the stream on the caller's side cancels the run cooperatively. The last completed step's checkpoint is kept.

### Wire format

The server sends Server-Sent Events: one `event: <mode>` line and one `data: <json>` line per event, with an `id` equal to a monotonic event sequence number. Clients that disconnect can reconnect with `Last-Event-ID` and receive events they missed, for as long as the server's retention window allows (RFP 0013).

## What we need built

### Must have

- **Stream modes.** Values, updates, messages, custom and debug, selectable together on one run.
- **Event types.** One typed event enum with a namespace for subgraphs.
- **Custom events.** A stream writer available in nodes and tools.
- **Backpressure and cancellation.** A slow consumer never blocks the run, and dropping the stream cancels it.

### Nice to have

- The server-sent events encoding and a decoder for clients
- Token streaming from model calls made inside tools

## How it will be verified

- **Ordering tests:** for any run, the `updates` events applied in order reproduce the final `values` state.
- **Chunk tests:** `messages` events for a model call concatenate to the final assistant message.
- **Slow-consumer tests:** a consumer that reads slowly still receives every non-token event in order.
- **Reconnect tests over the server:** disconnecting and reconnecting with `Last-Event-ID` yields a complete, gap-free sequence.

## Alternatives considered

- **One stream of everything, filtered client-side.** Simpler API, but wasteful over the network and noisy for chat clients.
- **WebSockets as the wire format.** Bidirectional, but SSE works through more proxies, reconnects natively and is enough since input goes through ordinary requests.
- **Dropping events under backpressure.** It keeps the stream alive but makes the stream unreliable for anything except tokens.

## Open questions

- Should the `messages` mode include model calls made inside tools, or only those made by graph nodes?
- How long should the server keep events for reconnects by default?

## Resources

- [RFP 0005: The graph runtime](0005-graph-runtime.md)
- [RFP 0013: The agent server](0013-agent-server.md)
- [RFP 0020: The language-neutral spec and ThinkGraph for Go](0020-spec-and-go.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
