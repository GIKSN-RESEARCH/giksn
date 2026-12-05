# RFP 0001: ThinkGraph architecture and product map

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Architecture
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2026-12-21
- Est. build: 1-2 weeks
- Skills: Rust, Cargo workspaces, CI
- Discussion:
- Decision:
- Depends on: 

## Summary

The map for everything else: the ThinkGraph products, how they layer, which crates and repositories hold them, the rules that keep the layers apart and the order they get built in. The first build task is the workspace skeleton that every later RFP fills in.

ThinkGraph is a complete agent engineering stack in Rust, with a native Go implementation to follow. It will cover the whole lifecycle of an agent:

- **Build:** core model and tool abstractions, retrieval, a durable graph runtime, ready-made agents and a harness for long-running agents.
- **Run:** an agent server and a CLI that packages and runs agents anywhere.
- **Debug:** a visual studio for stepping through runs.
- **Observe and evaluate:** tracing, datasets, evaluations, prompt management and monitoring.

This RFP defines the products, how they layer, where each one lives and the order they will be built in. Every product listed here gets its own RFP.

## Why this matters

Agent engineering today is split between a mature Python and TypeScript ecosystem and a thin Rust one. Teams that want Rust's guarantees in production (memory safety, predictable latency, single static binaries, real concurrency) have to give up the surrounding tooling: durable execution, tracing, evaluation and a debugger.

ThinkGraph closes that gap end to end. Building the whole stack, rather than one library, matters because the pieces only become useful together. A graph runtime is much more valuable when its checkpoints can be inspected in a studio, its traces analysed and its regressions caught by evaluations.

## Proposed design

### Principles

- **Typed at the edges.** Tool arguments, structured output and graph state are Rust types, checked at compile time where possible and validated at run time where not.
- **Durable by default.** Every graph step can be checkpointed, resumed, inspected and replayed.
- **Open standards over invented ones.**
  - Traces use OpenTelemetry.
  - The server API is published as OpenAPI.
  - Tools interoperate with the Model Context Protocol.
  - Models are reached through their own APIs or any OpenAI-compatible endpoint.
- **Self-hostable, no lock-in.** Every product, including observability and evaluation, runs on your own infrastructure under MIT OR Apache-2.0.
- **Honest scope.** Each product ships when its RFP is accepted and its tests pass, not before.

### Product map

| Product | What it does | RFP |
| --- | --- | --- |
| ThinkGraph Core | Messages, models, tools, prompts, composition, structured output | 0002, 0003, 0004 |
| ThinkGraph Runtime | Durable graph execution: state, reducers, supersteps, subgraphs | 0005 |
| ThinkGraph Checkpoint | Persistence, time travel and forking, with SQLite and Postgres backends | 0006 |
| Human in the loop | Interrupts, approvals and resuming | 0007 |
| Streaming | Stream modes, event model and wire format | 0008 |
| ThinkGraph Agents | A ready-made agent with middleware | 0009 |
| Tracing | OpenTelemetry instrumentation across every layer | 0010 |
| ThinkGraph Retrieval | Documents, loaders, splitters, embeddings, vector stores, retrievers | 0011 |
| ThinkGraph Memory | Long-term, namespaced memory with semantic search | 0012 |
| ThinkGraph Server | Assistants, threads, runs, crons and store over HTTP, with a durable task queue | 0013 |
| ThinkGraph CLI | Project scaffolding, dev server, image builds | 0014 |
| MCP | Using MCP servers as tools, and exposing graphs as MCP servers | 0015 |
| ThinkGraph Studio | Visual graph debugger with state inspection and time travel | 0016 |
| ThinkGraph Harness | Planning, virtual filesystem, subagents, skills and sandboxes for long-running agents | 0017 |
| ThinkGraph Lens | Trace explorer, datasets, evaluations, experiments, prompt registry, monitoring | 0018 |
| Integrations | Model, embedding and vector store providers, plus standard conformance tests | 0019 |
| ThinkGraph for Go | A native Go implementation from a shared spec | 0020 |

### Layering

```mermaid
%% caption: How the products layer
flowchart TB
  Core[Core: messages, models, tools, prompts]
  Retrieval[Retrieval]
  Runtime[Runtime: graph, state, supersteps]
  Checkpoint[Checkpoint backends]
  Agents[Agents and middleware]
  Harness[Harness: planning, files, subagents, sandboxes]
  Memory[Memory store]
  Server[Agent server]
  CLI[CLI]
  Studio[Studio]
  Lens[Lens]
  Core --> Retrieval
  Core --> Runtime
  Runtime --> Checkpoint
  Runtime --> Agents
  Agents --> Harness
  Memory --> Agents
  Runtime --> Server
  Server --> CLI
  Server --> Studio
  Runtime -. OpenTelemetry .-> Lens
```

Dependency rules, enforced in CI:

- **Core** depends on no runtime, no HTTP server and no database. It must compile with only `serde`, `futures` and its own types.
- **Runtime** depends on Core. **Agents** and **Harness** depend on Runtime.
- **Integrations** depend only on Core and Retrieval, never on Runtime.
- **Server** depends on Runtime, but nothing in the libraries depends on Server.
- **Lens and Studio** talk to everything else only over published protocols (OTLP and the server's OpenAPI). They never link to the libraries.

### Where things live

| Repository | Contents |
| --- | --- |
| `GIKSN-RESEARCH/thinkgraph` | Rust workspace: core, retrieval, runtime, checkpoint backends, agents, harness, memory, server, CLI, first-party integrations, `spec/` |
| `GIKSN-RESEARCH/thinkgraph-lens` | Lens backend and the shared web console used by Lens and Studio |
| `GIKSN-RESEARCH/thinkgraph-go` | The Go implementation |

### Crate names

The crate users depend on is `thinkgraph`. It re-exports the common API behind feature flags. The underlying crates are:

- `thinkgraph-core`, `thinkgraph-macros`, `thinkgraph-retrieval` and `thinkgraph-graph`
- `thinkgraph-checkpoint`, plus one crate per backend (`-sqlite`, `-postgres`)
- `thinkgraph-agents`, `thinkgraph-harness` and `thinkgraph-memory`
- `thinkgraph-server`, `thinkgraph-cli` and `thinkgraph-trace`
- integrations as `thinkgraph-<provider>`

### Build order

RFPs are numbered in the order they will be built. All of them are open for proposals now. Work on an RFP starts once the RFPs it depends on have landed.

1. Foundations: core types, tools, prompts and composition (0002 to 0004).
2. The runtime: graph execution, checkpoints, interrupts and streaming (0005 to 0008).
3. Agents and tracing (0009, 0010).
4. Retrieval and memory (0011, 0012).
5. Server, CLI and MCP (0013 to 0015).
6. Studio (0016).
7. The harness for long-running agents (0017).
8. Lens (0018).
9. Integrations (0019), which also grow alongside every phase.
10. Go (0020), once the spec from phases 1 to 5 is stable.

### Non-goals for now

- **A no-code agent builder.** It may come later on top of the server and Lens.
- **A hosted commercial cloud.** Everything is designed to be self-hosted.
- **Training or fine-tuning models.** That belongs to the inference track.

## What we need built

### Must have

- **Workspace skeleton.** The `thinkgraph` Cargo workspace with an empty crate for every product in the crate list, building on stable Rust.
- **Dependency rules in CI.** A check that fails the build when a crate takes a dependency the layering rules forbid.
- **Umbrella crate.** `thinkgraph` re-exporting the other crates behind feature flags.
- **CI baseline.** Format, lint, test and docs jobs on Linux and macOS for every pull request.

### Nice to have

- An `examples/` folder with the reference application stubbed out, ready to grow with each release

## How it will be verified

- CI enforces the dependency rules: a crate that adds a forbidden dependency fails the build.
- Each product's RFP defines its own tests. This RFP is satisfied when every product listed here has an accepted RFP and at least one released version.
- A reference application built from three agents (described in the research notes) is maintained in `examples/` and runs end to end against every release.

## Alternatives considered

- **Bindings to an existing Python framework.** These would inherit its runtime model, its global interpreter lock and its packaging, and give users none of Rust's guarantees.
- **One library, not a stack.** Smaller, but it leaves Rust users without durable execution, observability or debugging, which is the actual gap.
- **Custom tracing and server protocols.** Faster to start, but existing dashboards, collectors and clients wouldn't work, and adoption would suffer.

## Open questions

- Should Studio and Lens be one web console or two? This RFP assumes one shared console with two areas.
- Which language should the web console use: TypeScript or Rust compiled to WebAssembly? See RFP 0018.
- Is the umbrella crate `thinkgraph` with feature flags easier for users than depending on individual crates?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
- [UP-002: How we'll build it in public](https://www.giksn.com/up/how-we-ll-build-it-in-public)
