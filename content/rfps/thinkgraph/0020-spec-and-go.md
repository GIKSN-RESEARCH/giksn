# RFP 0020: The language-neutral spec and ThinkGraph for Go

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Spec and Go
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-09-27
- Est. build: 6-8 weeks
- Skills: Go, JSON Schema, API design
- Discussion:
- Decision:
- Depends on: RFP 0002, RFP 0006, RFP 0008, RFP 0013

## Summary

A language-neutral spec of ThinkGraph's data formats and server API, with conformance fixtures, and ThinkGraph for Go: a native implementation built from that spec that can share checkpoints and servers with the Rust version.

ThinkGraph publishes a language-neutral spec of its data formats and server API, with conformance fixtures. ThinkGraph for Go is a native implementation built from that spec and checked by the same conformance suite. A Rust worker and a Go service can share threads, checkpoints and clients.

## Why this matters

A large share of backend and platform teams work in Go, and they will adopt a native Go library long before a Rust one. A thin wrapper over Rust would bring cross-compilation pain, unsafe boundaries and un-idiomatic APIs. A shared spec lets each language be idiomatic while staying compatible in what matters: the data on the wire and in the database.

## Proposed design

```mermaid
%% caption: One spec, two implementations
flowchart TB
  SPEC[spec/: JSON Schemas and OpenAPI] --> FIX[Conformance fixtures]
  FIX --> RS[ThinkGraph for Rust]
  FIX --> GO[ThinkGraph for Go]
  RS --> INT[(Shared checkpoints and server API)]
  GO --> INT
```

### The spec

Located in `spec/` in the main repository, versioned with core releases:

| Part | Format |
| --- | --- |
| Messages and content blocks | JSON Schema plus fixtures |
| Tool definitions, calls and results | JSON Schema plus fixtures |
| Stream events, per mode | JSON Schema plus fixtures |
| Checkpoint records and pending writes | JSON Schema plus fixtures, including migration cases |
| Store items and search requests | JSON Schema plus fixtures |
| Agent server API | OpenAPI document |
| Graph execution semantics | Prose plus executable scenarios: scripted graphs with expected step-by-step state |

Execution semantics are the hardest part to keep identical. The executable scenarios describe a graph, scripted node outputs and the expected sequence of states and checkpoints. Both implementations must reproduce them exactly.

### The conformance suite

- A runner, shipped in both languages, loads every fixture and scenario and checks the implementation against it.
- CI in each repository runs the suite on every pull request.
- Spec changes land in `spec/` first, with fixtures. An implementation that hasn't caught up fails visibly instead of drifting silently.

### Go module

`github.com/GIKSN-RESEARCH/thinkgraph-go`, with packages mirroring the Rust crates:
- `core`, `tools`, `graph`, `checkpoint` (plus `checkpoint/postgres` and `checkpoint/sqlite`)
- `agent` and `middleware`
- `store`, `server` and `trace`

The Go API should look like good Go:
- `context.Context` everywhere
- errors as values
- generics for typed state
- struct tags for tool schemas in place of Rust's macros

### Interoperability goals

- A thread started by a Rust worker can be resumed by a Go worker on the same Postgres database, and the reverse.
- The Go server implements the same OpenAPI, so Studio and the generated clients work with either.
- Traces from both use the same span model (RFP 0010), so Lens shows them identically.

### Order of work

1. Messages, tools and the agent loop.
2. The graph runtime and checkpoints.
3. The server.

Harness and retrieval follow once the core is stable. The Go implementation starts after phases 1 to 3 of RFP 0001 have accepted, stable specs.

## What we need built

### Must have

- **The spec.** JSON Schemas for messages, checkpoints and stream events, plus the server's OpenAPI document.
- **Conformance suite.** Fixtures and a runner both implementations must pass.
- **Go core and runtime.** Messages, tools, the graph runtime and checkpointing in Go.
- **Interoperability test.** A checkpoint written by Rust resumes in Go and the reverse.

### Nice to have

- The Go agent and middleware layer
- A Go client for the server API

## How it will be verified

- Both implementations pass 100% of the conformance suite in CI.
- A cross-language test starts a thread in Rust, interrupts it, resumes it in Go, interrupts again and finishes in Rust, with identical final state and checkpoints compared to a single-language run.
- Studio and the generated clients pass their contract tests against the Go server.

## Alternatives considered

- **Go bindings over the Rust library through cgo.** One codebase, but painful builds, unsafe memory boundaries and an API that feels foreign in Go.
- **No spec, just port the Rust code.** Faster at first, but the two would drift. Without shared fixtures, nobody can prove they are compatible.
- **A Go server only, no Go library.** Covers deployment, but not teams that want to build agents in Go.

## Open questions

- Should the spec be versioned independently from the Rust crates, with each implementation declaring which spec version it supports?
- How should features that exist in only one language be marked in the spec?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [RFP 0006: Checkpointing, persistence and time travel](0006-checkpointing.md)
- [RFP 0008: Streaming](0008-streaming.md)
- [RFP 0013: The agent server](0013-agent-server.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
