-- One-time release of content/rfps. Drizzle migrations must be self-contained.
-- scripts/migrations.test.ts compares every stored document with the Markdown.
-- Subsequent edits belong to the dashboard.
DO $catalogue$
DECLARE
  item record;
  spare integer := 9999;
  temporary_filename text;
  temporary_slug text;
  target_slug text;
BEGIN
  LOCK TABLE rfps, comments, rfp_proposals IN SHARE ROW EXCLUSIVE MODE;

  CREATE TEMP TABLE working_order (
    project text, filename text, predecessors text[], markdown text, staged_slug text
  ) ON COMMIT DROP;

  -- Map by topic, including both checkpoint drafts. Reserved numbers stay with
  -- the same number, even where that combines a placeholder with a named draft.
  INSERT INTO working_order (project, filename, predecessors, markdown) VALUES
    ('inference', '0001-cpu-forward-pass.md', ARRAY['inference-0001-cpu-forward-pass']::text[], $rfp$# RFP 0001: A CPU reference for the forward pass

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Model
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-09-13
- Est. build: 3-4 weeks
- Skills: Rust, linear algebra, safetensors, PyTorch
- Discussion:
- Decision:
- Depends on:

## Summary

Before any GPU kernel is written, the inference engine needs a slow, simple and correct Qwen3 forward pass on the CPU in plain Rust. Every later kernel is checked against it, layer by layer, so when two implementations disagree we can find the first layer where they diverge.

This RFP defines the reference model: loading weights, tokenizing, the transformer layers, a naive KV cache, greedy decoding and the tools that compare our tensors with a known-good reference.

## Why this matters

GPU kernels fail quietly. A wrong stride or an off-by-one in RoPE still produces fluent-looking text, just worse text. Without a trusted reference, the only test is "the output looks right", which catches almost nothing.

A CPU reference written for clarity, not speed, gives every later piece (CUDA kernels, the paged KV cache, batching, quantization) something exact to be compared against. It is also the easiest way for a new contributor to learn how the model works: every operation is a readable Rust function.

## Proposed design

### Scope

- **Model:** Qwen3 dense models, starting with the smallest checkpoint so tests run on a laptop.
- **Precision:** f32 everywhere. bf16 weights are converted to f32 on load.
- **Speed:** not a goal. Single-threaded is acceptable. Clarity wins every trade-off.

### The forward pass

```mermaid
%% caption: One forward pass, with the points where tensors are compared
flowchart TB
  TOK[Tokenizer: text to token ids] --> EMB[Token embedding]
  EMB --> L["Decoder layer x N"]
  subgraph Layer
    N1[RMSNorm] --> ATT["Attention: QKV projection, QK norm, RoPE, grouped-query attention"]
    ATT --> R1[Residual add]
    R1 --> N2[RMSNorm]
    N2 --> MLP["MLP: gate and up projection, SiLU, down projection"]
    MLP --> R2[Residual add]
  end
  L --> FN[Final RMSNorm]
  FN --> LM[LM head]
  LM --> LG[Logits]
  LG --> SM[Greedy pick of the next token]
  L -. dump per layer .-> CMP[Compare with golden tensors]
```

### Crate layout

| Crate | What it holds |
| --- | --- |
| `ie-tensor` | A minimal f32 tensor: shape, strides, matmul, elementwise ops, softmax. No external tensor library. |
| `ie-model` | Config parsing, safetensors loading, the Qwen3 layers and the forward pass |
| `ie-ref` | A CLI: `ie-ref generate` and `ie-ref compare` |

### Weights and tokenizer

- Weights load from the model's safetensors files using its `config.json`. Missing or mismatched tensors fail with the tensor's name and expected shape.
- Tokenization uses the model's own tokenizer file through an existing tokenizer crate. Writing a tokenizer is out of scope.

### KV cache

A plain per-layer `Vec` of keys and values that grows by one position per generated token. The paged cache comes later in its own RFP and will be tested against this one.

### Golden tensors and comparison

- A small Python script in `tools/golden/` runs the same model in PyTorch and writes the input ids, every layer's output and the final logits for a fixed set of prompts.
- `ie-ref compare` runs our forward pass on the same prompts and reports, for each layer, the maximum absolute and relative error. It stops at the first layer outside tolerance and prints which operation inside it disagrees.

> **Guarantee.** Every later kernel in the engine is accepted only when `ie-ref compare` passes against it.

## What we need built

### Must have

- **Tensor basics.** `ie-tensor` with matmul, add, multiply, softmax, RMSNorm and SiLU, each with unit tests against hand-computed values.
- **Weight loading.** Config parsing and safetensors loading into named f32 tensors with clear shape errors.
- **Qwen3 layers.** Embedding, RMSNorm, attention with QK norm, RoPE and grouped-query attention, the MLP and the LM head.
- **Generation.** A naive KV cache and greedy decoding behind `ie-ref generate`.
- **Golden comparison.** The PyTorch dump script and `ie-ref compare` with per-layer error reports.

### Nice to have

- Top-k and temperature sampling
- Multi-threaded matmul behind a flag, as long as results stay bit-identical to the single-threaded path

## How it will be verified

- **Per-layer match.** On 20 fixed prompts, every layer's output matches the PyTorch reference within 1e-4 absolute error in f32.
- **Greedy match.** For the same prompts, the first 64 greedily generated tokens are identical to the reference.
- **Unit tests.** Each tensor operation is tested against hand-computed values, including non-square and single-row shapes.
- **Error messages.** A test loads a deliberately wrong weight file and checks the error names the tensor and both shapes.

## Alternatives considered

- **Start directly on the GPU.** Faster to something that runs, but with nothing to compare against, kernel bugs show up as slightly worse text and are found late.
- **Use an existing Rust tensor library for the reference.** Less code to write, but the reference would then share that library's bugs and hide the arithmetic we want contributors to read.
- **Compare only final logits.** Simpler, but it says that something is wrong without saying where.

## Open questions

- Which Qwen3 checkpoint should be the default for CI, given download size and runner memory?
- Should golden tensors be stored in the repository with Git LFS or regenerated in CI from a pinned PyTorch version?
- Is 1e-4 the right tolerance for f32, or should it differ for attention and the MLP?

## Resources

- [DS-001: Inside the inference engine we're building](https://www.giksn.com/ds/inside-the-inference-engine-we-re-building)
- [HW-001: The roofline of LLM inference](https://www.giksn.com/hw/the-roofline-of-llm-inference-and-what-it-asks-of-our-engine)
- [UP-002: How we'll build it in public](https://www.giksn.com/up/how-we-ll-build-it-in-public)
$rfp$),
    ('thinkgraph', '0001-framework-architecture.md', ARRAY[]::text[], $rfp$# RFP 0001: ThinkGraph architecture and product map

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
- Depends on:$rfp$ || ' ' || $rfp$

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
$rfp$),
    ('thinkgraph', '0002-core-types-and-models.md', ARRAY['thinkgraph-0001-typed-messages']::text[], $rfp$# RFP 0002: Core types, messages and chat models

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Core
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-01-04
- Est. build: 3-4 weeks
- Skills: Rust, serde, async, HTTP clients
- Discussion:
- Decision:
- Depends on: RFP 0001

## Summary

The types every other crate builds on: messages and content blocks, the chat model trait, structured output, errors and model configuration. Nothing in ThinkGraph can be written until these are settled.

This RFP defines the foundation every other ThinkGraph crate builds on:

- the message and content-block types
- the chat model trait, including streaming and token usage
- structured output
- the shared error type

These types live in `thinkgraph-core`. Their JSON form is part of the language-neutral spec, so the Go implementation and the server use exactly the same shapes.

## Why this matters

Every layer above Core passes messages around: agents, the graph state, the server API, traces and evaluations. If the message type is weak, every layer pays for it. Model providers also differ in how they represent tool calls, images, reasoning and usage. One canonical model, with provider adapters at the edge, keeps that mess out of user code.

## Proposed design

```mermaid
%% caption: How a model call flows through the core types
flowchart LR
  M[Messages and content blocks] --> T[ChatModel trait]
  T --> P1[Hosted model provider]
  T --> P2[OpenAI-compatible endpoint]
  P1 --> R[Response message]
  P2 --> R
  R --> S[Structured output parser]
  S --> V[Typed Rust value]
  R --> E[Stream of events]
```

### Messages

`Message` is a closed enum with four roles. Each message has an optional stable `id`, used for deduplication in graph state (RFP 0005), and free-form `metadata`.

```rust
pub enum Message {
    System(SystemMessage),
    User(UserMessage),
    Assistant(AssistantMessage),
    Tool(ToolMessage),
}
```

Every message holds a list of content blocks rather than a single string:

```rust
pub enum ContentBlock {
    Text { text: String },
    Image { source: MediaSource, mime: String },
    Audio { source: MediaSource, mime: String },
    File { source: MediaSource, mime: String, name: Option<String> },
    Reasoning { text: Option<String>, signature: Option<String> },
    ToolCall(ToolCall),
    ToolResult(ToolResult),
}
```

`MediaSource` is a URL, base64 data or a provider file id. Text-only helpers (`Message::user("hi")`, `msg.text()`) keep the common case short.

`AssistantMessage` also carries:
- `tool_calls`, a convenience view over the `ToolCall` blocks
- `usage`: input, output, cached and reasoning tokens
- `stop_reason`
- `response_metadata`, which keeps provider fields we don't model

### The chat model trait

```rust
pub trait ChatModel: Send + Sync {
    fn invoke<'a>(&'a self, req: ModelRequest) -> BoxFuture<'a, Result<AssistantMessage>>;
    fn stream<'a>(&'a self, req: ModelRequest) -> BoxStream<'a, Result<MessageChunk>>;
    fn profile(&self) -> &ModelProfile;
}
```

- The trait is object-safe, so models can be stored as `Arc<dyn ChatModel>` and swapped at run time.
- `ModelRequest` holds:
  - the messages
  - tool definitions and the tool choice
  - an optional response format
  - temperature and maximum tokens
  - stop sequences
  - provider-specific options as a typed escape hatch
- `MessageChunk` streams deltas: text, partial tool-call arguments and usage. Chunks add together into a full `AssistantMessage`.
- `ModelProfile` declares what the model supports: tool calling, parallel tool calls, structured output modes, image input, reasoning output and context window. Higher layers use the profile to pick strategies rather than guessing.

### Structured output

`model.with_structured_output::<T>()` returns a runnable that yields `T`, for any `T: JsonSchema + DeserializeOwned`.

- **Strategy:** use the provider's native JSON schema mode when the profile supports it. Otherwise fall back to forcing a single tool call whose arguments are `T`.
- **Errors:** a validation failure returns a typed error containing the raw output, so callers or middleware can retry with feedback.

### Errors

`thinkgraph_core::Error` is a non-exhaustive enum covering:
- provider errors, keeping the HTTP status and the provider's error code
- rate limits, with a retry-after hint
- context-length overflow
- output parse and validation failures
- cancellation and timeouts

Errors classify themselves as retryable or not, so the retry middleware (RFP 0009) never has to string-match.

### Configuration

`RunConfig` travels with every call: tags, metadata, a cancellation token, the recursion limit, callbacks or tracing context, and arbitrary typed values. The graph runtime and tracing depend on it, so it is defined here.

## What we need built

### Must have

- **Message types.** Messages, roles and content blocks for text, images, tool calls, tool results and reasoning, with serde round-trips.
- **Chat model trait.** Invoke, stream and batch, plus model configuration and a single error type.
- **OpenAI-compatible provider.** One working provider so every later crate has a real model to test against.
- **Structured output.** A typed response from a JSON schema derived from a Rust type.

### Nice to have

- A second hosted provider to prove the trait isn't shaped around one API
- A fake model that replays scripted responses, for deterministic tests in every other crate

## How it will be verified

- Round-trip tests: every type serializes to JSON matching the spec fixtures in `spec/fixtures/messages/` and back, losslessly.
- Chunk aggregation property tests: any split of a response into chunks adds back to the same message.
- Every provider integration passes the standard model tests in RFP 0019, which exercise these types against real APIs.

## Alternatives considered

- **A string-only message content.** It is simpler, but it can't represent images, reasoning or interleaved tool calls without lossy hacks.
- **Async functions in traits instead of boxed futures.** Native async trait methods are not yet object-safe without extra machinery. Boxed futures cost one allocation per call, which is negligible next to a network round trip.
- **An open, map-based message type.** It is flexible, but it gives up the compile-time guarantees that are the point of using Rust.

## Open questions

- Should `Reasoning` blocks round-trip their provider signatures by default, or only when the same provider is used for the next turn?
- Should audio and video output get first-class blocks now, or wait for real demand?

## Resources

- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [RFP 0003: Tools and the #[tool] macro](0003-tools.md)
- [RFP 0004: Prompts, runnables and composition](0004-prompts-and-composition.md)
- [RFP 0005: The graph runtime](0005-graph-runtime.md)
- [RFP 0010: Tracing and observability](0010-tracing.md)
- [RFP 0011: Retrieval: documents, loaders, splitters, embeddings and vector stores](0011-retrieval.md)
- [RFP 0012: Long-term memory store](0012-memory-store.md)
- [RFP 0019: Integrations, standard tests and packaging](0019-integrations.md)
- [RFP 0020: The language-neutral spec and ThinkGraph for Go](0020-spec-and-go.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0003-tools.md', ARRAY['thinkgraph-0003-tg-0003']::text[], $rfp$# RFP 0003: Tools and the #[tool] macro

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Tools
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-01-18
- Est. build: 2-3 weeks
- Skills: Rust, proc macros, JSON Schema
- Discussion:
- Decision:
- Depends on: RFP 0002

## Summary

How a plain Rust function becomes a tool a model can call: the tool trait, the `#[tool]` macro that generates its schema, return values, tool context, toolkits and how calls are executed.

This RFP defines:
- the `Tool` trait
- the `#[tool]` procedural macro, which turns an async Rust function into a tool with a generated JSON schema
- how tool arguments are validated
- how tool errors reach the model
- how tools get access to run-time context, such as graph state, the memory store and the stream writer

## Why this matters

In dynamic languages, a tool's schema comes from a docstring and type hints, and nothing stops the two from drifting apart. The model then calls the tool with arguments the function can't accept, and the failure surfaces deep inside the tool. Rust can do better: the function signature is the schema, and arguments are parsed into real types before the function runs.

## Proposed design

```mermaid
%% caption: From a Rust function to an executed tool call
flowchart LR
  F["async fn with #[tool]"] --> G[Generated tool struct]
  G --> SC[JSON schema]
  SC --> MD[Sent to the model]
  MD --> C[Tool call from the model]
  C --> D[Deserialize arguments]
  D --> X[Run the function with tool context]
  X --> TR[Tool result message]
```

### The trait

```rust
pub trait Tool: Send + Sync {
    fn definition(&self) -> &ToolDefinition; // name, description, JSON schema
    fn call<'a>(&'a self, args: serde_json::Value, ctx: ToolContext<'a>)
        -> BoxFuture<'a, Result<ToolOutput, ToolError>>;
}
```

- `ToolOutput` is a list of content blocks: text, images or files. It can also include an optional artifact that is kept in state but not sent to the model.
- `ToolError` has two kinds:
  - **`Recoverable`:** the message goes back to the model as a tool result marked as an error, so it can correct itself.
  - **`Fatal`:** the error stops the run.

### The macro

```rust
/// Search the web and return the top results.
#[tool]
async fn search(
    /// What to search for.
    query: String,
    /// Maximum results, 1 to 20.
    #[schema(range(min = 1, max = 20))]
    limit: Option<u8>,
    ctx: ToolContext<'_>,
) -> Result<Vec<Hit>, ToolError> { /* ... */ }
```

The macro generates a unit struct `Search` that implements `Tool`, with:

- **Name:** taken from the function name. It can be overridden with `#[tool(name = "...")]`.
- **Description:** taken from the doc comment. Parameter doc comments become field descriptions in the schema.
- **Schema:** generated with `schemars` from the parameter types. `Option<T>` makes a field optional, and `#[schema(...)]` adds constraints.
- **Argument parsing:** a typed arguments struct is deserialized with `serde`. A failure becomes a `Recoverable` error naming the field and the expected type, which models can usually fix in one retry.
- **Context:** a parameter of type `ToolContext` is injected and never appears in the schema.

### Return values

Any `T: Serialize` is serialized to JSON text for the model. Returning `ToolOutput` gives full control over content blocks.

### Tool context

`ToolContext` exposes:
- the current graph state, read-only and typed as `ctx.state::<S>()`
- the memory store (RFP 0012)
- the custom stream writer (RFP 0008)
- the run config
- the tool call id
- the ability to return a `Command` that updates graph state directly (RFP 0005)

The last one lets a tool such as "save note" change state without going through the model.

### Toolkits

A `Toolkit` is a named collection of tools sharing configuration, such as a GitHub client. Toolkits flatten into a tool list.

### Execution

The runtime executes tool calls (RFP 0009 owns the policy):
- Parallel calls run concurrently, up to a configurable limit.
- Each call gets a timeout.
- Cancellation propagates through the context.

## What we need built

### Must have

- **Tool trait.** Name, description, schema and an async call method returning a tool result.
- **`#[tool]` macro.** Generates the tool from an async function and its doc comment, with argument schemas from the parameter types.
- **Tool context.** Access to run configuration, the stream writer and the store from inside a tool.
- **Execution.** Parallel tool calls with per-call errors returned to the model, not raised.

### Nice to have

- Toolkits that group related tools behind one constructor
- Compile-fail tests that show the macro's error messages

## How it will be verified

- **Snapshot tests of generated schemas** for every supported type: primitives, `Option`, `Vec`, maps, enums with and without data, nested structs and constraints.
- **Provider acceptance:** the standard integration tests (RFP 0019) send each schema shape to every provider and confirm it is accepted.
- **Compile-fail tests** (`trybuild`) for unsupported signatures, with readable error messages.
- **A measurement of the macro's compile-time cost** on a crate with 100 tools, kept under a stated budget.

## Alternatives considered

- **Hand-written schemas.** They are flexible but drift from the code, which is the problem this RFP exists to solve.
- **A builder API without macros.** It is supported as the underlying layer (`FnTool::new(name, schema, closure)`), but too verbose for the common case.
- **Treating every argument error as fatal.** That wastes the model's ability to self-correct, which is reliable for type and range errors.

## Open questions

- Should tool calls validate against the schema (types and constraints) before deserializing, or rely on `serde` errors alone?
- How should enums with data map to schemas that every provider accepts?
- Should synchronous functions be supported directly, run on a blocking thread pool?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [RFP 0009: Agents and middleware](0009-agents-and-middleware.md)
- [RFP 0015: Model Context Protocol support](0015-mcp.md)
- [RFP 0019: Integrations, standard tests and packaging](0019-integrations.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0004-prompts-and-composition.md', ARRAY['thinkgraph-0004-tg-0004']::text[], $rfp$# RFP 0004: Prompts, runnables and composition

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Composition
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-02-01
- Est. build: 2-3 weeks
- Skills: Rust, async streams, templating
- Discussion:
- Decision:
- Depends on: RFP 0002

## Summary

The small composition layer between single model calls and full graphs: the Runnable trait, sequencing and parallel steps, prompt templates, output parsers and wrappers for retries, fallbacks and timeouts.

This RFP defines:
- a `Runnable` trait, the common interface for anything that takes an input and produces an output (models, prompts, parsers, retrievers, compiled graphs)
- composition operators for building pipelines from runnables
- prompt templates for strings and chat messages
- output parsers
- reliability wrappers: retry, fallback, timeout, rate limiting and caching

## Why this matters

Not every model call needs a graph. Simple flows like "fill a prompt, call a model, parse the output" should be one line, and they should still get batching, streaming, retries and tracing for free. A shared interface also lets any of these pieces be dropped into a graph node or exposed by the server without glue code.

## Proposed design

```mermaid
%% caption: A composed chain and its reliability wrappers
flowchart LR
  I[Input] --> PT[Prompt template]
  PT --> RT[Retry and fallback wrapper]
  RT --> CM[Chat model]
  CM --> OP[Output parser]
  OP --> O[Typed output]
  I --> PAR[parallel! branches]
  PAR --> PT
```

### Runnable

```rust
pub trait Runnable<I, O>: Send + Sync {
    fn invoke<'a>(&'a self, input: I, cfg: &'a RunConfig) -> BoxFuture<'a, Result<O>>;
    fn stream<'a>(&'a self, input: I, cfg: &'a RunConfig) -> BoxStream<'a, Result<O::Chunk>>
        where O: Streamable { /* default: invoke then yield once */ }
    fn batch<'a>(&'a self, inputs: Vec<I>, cfg: &'a RunConfig) -> BoxFuture<'a, Vec<Result<O>>>
        { /* default: concurrent invoke, bounded by cfg.max_concurrency */ }
}
```

Input and output types are checked at compile time. `I` and `O` must be `Send + 'static`. Anything crossing the server boundary must also be `Serialize + DeserializeOwned`.

### Composition

| Operation | Method | Result |
| --- | --- | --- |
| Sequence | `a.pipe(b)` | Output of `a` feeds `b` |
| Parallel | `parallel!{ "x" => a, "y" => b }` | Runs both on the same input, returns a struct or map |
| Map | `a.map(f)` | Applies a plain function to the output |
| Branch | `branch(cond, then, else)` | Picks a runnable at run time |
| Passthrough | `passthrough().assign("k", a)` | Adds a computed field to the input |

Streaming flows through a sequence. If every step supports streaming, the first output chunk arrives without waiting for the whole pipeline.

### Prompt templates

- **`PromptTemplate`** formats strings with named variables, using `{name}` syntax and a strict mode that rejects missing or extra variables.
- **`ChatPromptTemplate`** builds a list of messages from role templates and a `placeholder("history")` slot that splices in an existing message list.
- **Variable checking:** a template's variables are known when it is created, so a missing variable is an error before any model call. A typed variant, `#[derive(Prompt)]` on a struct, checks variables at compile time.
- **Loading templates:** templates can be loaded from files or from the Lens prompt registry (RFP 0018), pinned by version or tag.

### Output parsers

Parsers are runnables from `AssistantMessage` to some type:
- string
- JSON into `T`, with streaming partial-JSON support
- comma-separated list
- enum choice

Most structured needs should use `with_structured_output` (RFP 0002). Parsers exist for models and formats without native support.

### Reliability wrappers

Every runnable gets these combinators:
- `.with_retry(policy)`: exponential backoff with jitter, retrying only errors that classify themselves as retryable
- `.with_fallbacks([b, c])`: tries alternatives in order on failure
- `.with_timeout(d)`
- `.with_rate_limit(limiter)`: a token bucket shared across runnables
- `.with_cache(cache)`: exact-match by default, with a semantic cache as an optional integration

## What we need built

### Must have

- **Runnable trait.** Invoke, stream and batch with one input and one output type.
- **Composition.** Sequencing with `then` and a `parallel!` macro for branches.
- **Prompt templates.** String and chat templates with typed variables checked at build time where possible.
- **Reliability wrappers.** Retry with backoff, fallback to another runnable and timeout.

### Nice to have

- Output parsers for JSON, lists and enums
- Streaming through a whole chain, not only the last step

## How it will be verified

- Tests showing every composition operator preserves streaming, batching and cancellation.
- Retry tests with a fake model that fails a set number of times, checking backoff timing and that non-retryable errors are never retried.
- Compile-fail tests showing that mismatched pipeline types produce a readable error.
- Template tests covering missing and extra variables, escaping and placeholder splicing.

## Alternatives considered

- **No composition layer, only graphs.** Graphs are the right tool for anything stateful or looping, but they are too heavy for a three-step pipeline.
- **A macro-based pipeline DSL.** It looks neat in examples but produces poor compiler errors. Method chaining keeps errors readable.
- **Dynamic, untyped values between steps.** Easier to compose, but it moves type errors to run time.

## Open questions

- Should `parallel!` return generated structs (typed) or `serde_json::Map` (flexible) by default?
- How much of the composition layer will users actually reach for once agents and graphs exist? Should it stay deliberately small?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [RFP 0011: Retrieval: documents, loaders, splitters, embeddings and vector stores](0011-retrieval.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0005-graph-runtime.md', ARRAY['thinkgraph-0006-graph-runtime']::text[], $rfp$# RFP 0005: The graph runtime

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Runtime
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-02-15
- Est. build: 4-6 weeks
- Skills: Rust, async, proc macros, property tests
- Discussion:
- Decision:
- Depends on: RFP 0002

## Summary

The heart of ThinkGraph: a runtime that executes stateful graphs in supersteps, with typed state and per-field reducers, conditional edges, parallel fan-out, commands and subgraphs. Checkpointing, interrupts and streaming are all built on its execution rules.

ThinkGraph Runtime executes stateful graphs in supersteps. This RFP defines:
- how state is declared, with per-field reducers
- how nodes, edges, conditional edges and fan-out work
- how nodes control flow with commands
- how subgraphs nest
- the execution semantics that make checkpointing, interrupts and streaming possible (RFPs 0006 to 0008)

## Why this matters

Agents are loops with branches, parallel work, pauses and failures. Encoding that in plain async code makes it impossible to checkpoint, resume or inspect. A graph with explicit state and well-defined steps gives the runtime enough structure to save progress after every step and resume after a crash or a human decision.

## Proposed design

```mermaid
%% caption: The superstep cycle
flowchart LR
  A[Pick triggered nodes and Send targets] --> B[Run them in parallel on one state snapshot]
  B --> C[Merge writes through reducers in node order]
  C --> D[Save checkpoint and emit stream events]
  D --> E{END or step limit?}
  E -- no --> A
  E -- yes --> F[Return final state]
```

### State

State is a plain Rust struct. Each field declares how concurrent updates merge:

```rust
#[derive(State, Clone, Serialize, Deserialize)]
struct Research {
    #[reducer(messages)]          // append, replacing any message with the same id
    messages: Vec<Message>,
    #[reducer(append)]
    sources: Vec<String>,
    draft: Option<String>,        // default reducer: last write wins
}
```

`#[derive(State)]` generates:
- `ResearchUpdate`, where every field is optional. Fields that can be `None` themselves use `Patch<T>` (`Keep`, `Set(T)`, `Clear`), so "leave alone" and "set to nothing" can't be confused.
- `apply(&mut self, update)`, which uses each field's reducer.
- a JSON schema of the state, used by the server and Studio.

The built-in reducers are `replace` (the default), `append`, `messages`, `merge` (for maps), `add` (for numbers) and a custom function: `#[reducer(with = my_fn)]`.

### Nodes and edges

```rust
let graph = StateGraph::<Research>::new()
    .node("plan", plan)
    .node("search", search)
    .node("write", write)
    .edge(START, "plan")
    .conditional_edges("plan", route, ["search", "write"])
    .edge("search", "plan")
    .edge("write", END)
    .compile(CompileOptions::default().checkpointer(saver))?;
```

- **A node** is an async function `(&S, &NodeContext) -> Result<NodeResult<S>>`. A `NodeResult` is an update, a `Command` or a list of `Send`s.
- **A conditional edge** is a function from state to the next node name or names.
- **Node names** are strings, validated at compile time of the graph, not of the Rust program. Compiling the graph fails on unknown names, unreachable nodes, missing paths to `END` and conditional targets that weren't declared.

### Commands and fan-out

- **`Command`** combines a state update with a jump: `Command::update(u).goto("write")`. It lets a node decide where to go without a separate routing function. It can also target the parent graph from inside a subgraph.
- **`Send::new("search", payload)`** schedules a node with its own input. Returning several `Send`s fans work out in parallel, the map step of map-reduce, and their updates merge through the reducers.

### Execution semantics

Execution happens in supersteps:
1. Determine the nodes to run: the ones triggered by the previous step's edges, plus any `Send` targets.
2. Run them concurrently, each against the same snapshot of state.
3. When all have finished, apply their updates in a deterministic order (the node order in the graph definition) through the reducers.
4. Save a checkpoint (RFP 0006), emit stream events (RFP 0008) and continue.

What this guarantees:
- **No partial state.** A node never sees another node's partial writes from the same step.
- **Failure handling.** If a node fails, the step fails. The completed nodes' writes are saved as pending writes, so a retry reruns only the failed node.
- **A step limit.** A recursion limit, 25 steps by default and configurable per run, stops runaway loops with a clear error.
- **Retry policies.** Each node can have its own retry policy, with backoff and a set of retryable error classes.

### Subgraphs

A compiled graph can be a node in another graph:
- **Same state type:** it works directly.
- **Different state type:** the parent provides input and output mapping functions.

Subgraph checkpoints live under a namespace of the parent's checkpoint, so Studio can show the whole tree.

### Functional API

For flows that don't need explicit nodes, `#[entrypoint]` and `#[task]` macros turn ordinary async functions into a durable workflow:
- each `task` call is checkpointed
- on resume, completed tasks return their saved results instead of running again

It compiles to the same runtime.

## What we need built

### Must have

- **State derive.** `#[derive(State)]` with per-field reducers, the generated update type and `Patch<T>`.
- **Graph builder and validation.** Nodes, edges and conditional edges, with unknown, unreachable and dead-end nodes rejected when the graph compiles.
- **Superstep executor.** Deterministic merge order, pending writes on failure, the step limit and per-node retry.
- **Commands and Send.** Jumps, parent-graph targets and parallel fan-out.

### Nice to have

- Subgraphs with input and output mapping
- The functional API: `#[entrypoint]` and `#[task]`

## How it will be verified

- **Determinism tests:** the same graph, inputs and scripted model outputs always produce identical state and checkpoints, across many runs and thread counts.
- **Reducer property tests:** apply order within a step doesn't change the result for commutative reducers. For non-commutative ones the defined order is respected.
- **Failure injection:** a node failing mid-step leaves completed nodes' writes pending, and a retry doesn't rerun them.
- **Graph validation tests:** each class of invalid graph fails to compile with a readable error.
- **Ports of the three reference agents** from the research notes, compared for length and clarity against equivalents written in Python.

## Alternatives considered

- **Untyped state as a JSON map.** It matches dynamic languages and is easier to build, but it gives up the compile-time checks that justify Rust.
- **Typed node handles instead of string names.** Safer, but conditional edges become awkward because their targets are chosen from data. Validating names when the graph is compiled catches the same mistakes before the first request.
- **Applying writes as soon as each node finishes.** Lower latency, but it makes results depend on timing and breaks deterministic replay.

## Open questions

- How should the generated update type handle nested structs whose own fields have reducers?
- Should a node be allowed to take `&mut S` for simple sequential graphs, as a convenience?
- Is 25 the right default recursion limit for long-running agents, or should agents built on the harness raise it?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [RFP 0006: Checkpointing, persistence and time travel](0006-checkpointing.md)
- [RFP 0007: Interrupts and human in the loop](0007-interrupts.md)
- [RFP 0008: Streaming](0008-streaming.md)
- [RFP 0009: Agents and middleware](0009-agents-and-middleware.md)
- [RFP 0010: Tracing and observability](0010-tracing.md)
- [RFP 0013: The agent server](0013-agent-server.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0006-checkpointing.md', ARRAY['thinkgraph-0002-checkpoints', 'thinkgraph-0007-checkpointing-and-durable-state']::text[], $rfp$# RFP 0006: Checkpointing, persistence and time travel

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
$rfp$),
    ('thinkgraph', '0007-interrupts.md', ARRAY['thinkgraph-0008-interrupts']::text[], $rfp$# RFP 0007: Interrupts and human in the loop

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Human in the loop
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-03-15
- Est. build: 2-3 weeks
- Skills: Rust, async
- Discussion:
- Decision:
- Depends on: RFP 0005, RFP 0006

## Summary

How a running graph stops to ask a person something and resumes with their answer, minutes or days later and possibly in another process. Covers dynamic interrupts, resume values, several pending interrupts, static breakpoints and the standard approval patterns.

This RFP defines how a running graph pauses to ask a person something, and how it resumes with their answer, minutes or days later and possibly in a different process. It covers:
- dynamic interrupts called from inside nodes and tools
- static breakpoints
- the resume protocol
- the standard approval patterns

## Why this matters

Production agents need people at key moments: approving a payment, editing a drafted email, choosing between options, supplying a missing detail. Without first-class support, teams build ad hoc pause flags that don't survive restarts and can't be inspected. Combined with checkpoints, an interrupt is just a saved point in the run that waits for input.

## Proposed design

```mermaid
%% caption: An interrupt and its resume
sequenceDiagram
  participant G as Graph
  participant C as Checkpoint saver
  participant P as Person
  G->>G: node calls interrupt with a question
  G->>C: save checkpoint with the pending interrupt
  G-->>P: run ends with status interrupted
  P->>G: resume with an answer
  G->>C: load the checkpoint
  G->>G: rerun the node, interrupt returns the answer
  G->>C: save the next checkpoint
```

### Dynamic interrupts

Any node or tool can call:

```rust
let answer: Approval = ctx.interrupt(ApprovalRequest {
    action: "send_email".into(),
    args: draft.clone(),
}).await?;
```

On the first execution:
1. `interrupt` saves the request payload with the checkpoint.
2. It returns a special `Interrupted` error that the `?` operator propagates.
3. The run ends with status `interrupted`, and the payload is returned to the caller and streamed as an event.

### Resuming

The caller resumes with:

```rust
graph.invoke(Command::resume(Approval::Approve), &cfg).await?;
```

The interrupted node runs again from its beginning. This time `interrupt` returns the resume value instead of pausing. A node can call `interrupt` several times. Resume values match calls by their order within the node, so a node that asks two questions gets two answers.

Because the node re-runs, any work before the `interrupt` call executes again. The guidance, enforced in docs and in a lint in the examples: put side effects after interrupts, or inside `task`s, whose results are checkpointed.

### Multiple pending interrupts

When parallel nodes interrupt in the same step, the run reports all pending interrupts, each with an id. The caller can resume them together with a map from interrupt id to value, or one at a time.

### Static breakpoints

`interrupt_before` and `interrupt_after`, given lists of node names, pause the graph around those nodes without any code inside them. They are set at compile time or per run, and are mainly used for debugging and in Studio.

### Standard patterns

These ship as middleware (RFP 0009) and helpers, so teams don't rebuild them:

- **Approve or reject** a tool call before it runs.
- **Edit** the arguments of a tool call, then run it.
- **Respond** instead of running the tool: the person's answer becomes the tool result.
- **Review and edit state**, via `update_state` plus resume (RFP 0006).

The approval middleware takes a policy saying which tools need approval and which responses each one allows. It emits a standard `HumanReviewRequest` payload that any frontend can render.

### Over the server

The agent server (RFP 0013) exposes interrupted threads with status `interrupted` and the pending payloads. A run created with a resume command continues the thread. Webhooks can notify an external inbox when a thread is waiting.

## What we need built

### Must have

- **`interrupt()`.** Pauses inside a node and returns the resume value when the run continues.
- **Resume.** A `Command::resume` that delivers one or several answers to the right interrupts.
- **Static breakpoints.** Pause before or after named nodes without changing node code.
- **Approval patterns.** Approve, edit and reject a tool call, shipped as reusable helpers.

### Nice to have

- Interrupt timeouts with a default answer for unattended agents
- Typed resume values checked at the interrupt site

## How it will be verified

- **Resume across processes:** interrupt in one process, resume from a different process using the same saver, and confirm identical results.
- **Multiple calls:** a node with two interrupts receives both answers in order.
- **Parallel interrupts:** two nodes interrupting in one step can be resumed individually and together.
- **Side-effect tests:** a side effect wrapped in a `task` before an interrupt runs exactly once across the pause.
- **Middleware tests:** approve, edit, respond and reject each produce the expected tool results and state.

## Alternatives considered

- **Resuming in the middle of the node** instead of re-running it. That needs serializing a suspended Rust future, which isn't possible without heavy machinery. Re-running with replayed answers is simple and predictable.
- **Only static breakpoints.** Too coarse: the decision to ask often depends on data inside the node.
- **A separate approval service** outside the graph. It duplicates state and loses the audit trail of who approved what, at which checkpoint.

## Open questions

- Should resume values be type-checked against a declared type at the interrupt site, or stay plain JSON over the server?
- Should interrupts support a timeout with a default answer, for unattended agents?

## Resources

- [RFP 0005: The graph runtime](0005-graph-runtime.md)
- [RFP 0006: Checkpointing, persistence and time travel](0006-checkpointing.md)
- [RFP 0009: Agents and middleware](0009-agents-and-middleware.md)
- [RFP 0013: The agent server](0013-agent-server.md)
- [RFP 0016: ThinkGraph Studio: the visual debugger](0016-studio.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0008-streaming.md', ARRAY['thinkgraph-0009-streaming']::text[], $rfp$# RFP 0008: Streaming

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
$rfp$),
    ('thinkgraph', '0009-agents-and-middleware.md', ARRAY[]::text[], $rfp$# RFP 0009: Agents and middleware

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Agents
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-04-12
- Est. build: 3-4 weeks
- Skills: Rust, async, API design
- Discussion:
- Decision:
- Depends on: RFP 0003, RFP 0005, RFP 0007

## Summary

ThinkGraph's ready-made agent: a model and its tools running in a loop on the graph runtime, customised through middleware with six hooks. Built-in middleware covers summarisation, approvals, retries and tool limits.

This RFP defines ThinkGraph's ready-made agent: a model and its tools in a loop, built on the graph runtime. It is customised through middleware with six hooks. The RFP also lists the built-in middleware that ships with it.

## Why this matters

Most teams don't want to hand-build a graph for a tool-calling agent. They want a well-tested loop they can shape: add a retry policy, require approval for some tools, trim long histories, switch models when one fails. Middleware gives that control without forking the loop. Because the agent compiles to a graph, it gets checkpoints, interrupts and streaming for free.

## Proposed design

```mermaid
%% caption: The agent loop and where middleware hooks run
flowchart TB
  IN[User message] --> BA[before_agent]
  BA --> BM[before_model]
  BM --> WM[wrap_model_call]
  WM --> AM[after_model]
  AM --> D{Tool calls?}
  D -- yes --> WT[wrap_tool_call]
  WT --> BM
  D -- no --> AA[after_agent]
  AA --> OUT[Final answer]
```

### Building an agent

```rust
let agent = Agent::builder(model)
    .system_prompt("You are a careful research assistant.")
    .tools([Search, FetchPage])
    .middleware(Retry::default())
    .middleware(HumanApproval::for_tools(["send_email"]))
    .response_format::<Report>()          // optional structured final answer
    .build()?;                            // a compiled graph

let out = agent.invoke(AgentInput::user("Summarise this week's papers"), &cfg).await?;
```

The compiled graph has a model node and a tool node in a loop:
- If the model responds with tool calls, they run and their results return to the model.
- If it responds without tool calls, the run ends, or the structured response is produced.

The agent's state is `AgentState { messages, structured_response }`. Users can extend it with their own fields.

### Middleware hooks

```rust
pub trait Middleware<S>: Send + Sync {
    async fn before_agent(&self, state: &S, rt: &Runtime) -> Result<Option<Update<S>>> { Ok(None) }
    async fn before_model(&self, state: &S, rt: &Runtime) -> Result<Option<Update<S>>> { Ok(None) }
    async fn wrap_model_call(&self, req: ModelRequest, next: ModelNext<'_>) -> Result<AssistantMessage> { next.run(req).await }
    async fn after_model(&self, state: &S, rt: &Runtime) -> Result<Option<Update<S>>> { Ok(None) }
    async fn wrap_tool_call(&self, call: ToolCall, next: ToolNext<'_>) -> Result<ToolMessage> { next.run(call).await }
    async fn after_agent(&self, state: &S, rt: &Runtime) -> Result<Option<Update<S>>> { Ok(None) }
}
```

- Every hook has a default implementation, so a middleware implements only what it needs.
- The `before` hooks run in registration order and the `after` hooks run in reverse, like web server middleware.
- The `wrap` hooks nest, so the first registered wraps the outermost.
- A `before` or `after` hook can return an update, or a `Command` that jumps to a node: for example, ending early.
- Middleware can add its own state fields and its own tools, so a feature like planning comes as one self-contained unit.

### Built-in middleware

| Middleware | Hook | What it does |
| --- | --- | --- |
| `Retry` | wrap model, wrap tool | Retries retryable errors with backoff |
| `ModelFallback` | wrap model | Tries the next model when one fails |
| `HumanApproval` | wrap tool | Pauses before chosen tools for approve, edit, respond or reject (RFP 0007) |
| `Summarization` | before model | Summarises old messages once the history passes a token threshold |
| `ToolCallLimit` | wrap tool | Caps tool calls per run or per tool |
| `ModelCallLimit` | before model | Caps model calls per run |
| `PiiRedaction` | before and after model | Detects and masks configured patterns |
| `ContextEditing` | before model | Clears stale tool results from the context |
| `DynamicModel` | wrap model | Picks the model per call from state, such as cheaper for simple turns |
| `DynamicTools` | wrap model | Narrows the tools offered per call |

### Tool execution policy

- Parallel tool calls in one model turn run concurrently, up to a limit.
- Each call has a timeout.
- A `Recoverable` tool error becomes an error tool result for the model. A `Fatal` error ends the run.
- Unknown tool names and invalid arguments are returned to the model as recoverable errors.

### Multi-agent

Agents are graphs, so they compose as subgraphs:
- **Supervisor:** one agent routes to others, exposed as tools with `agent.as_tool()`.
- **Handoff:** an agent's tool returns a `Command` that transfers control to another agent.

Both are documented patterns with examples, not separate abstractions.

## What we need built

### Must have

- **Agent builder.** Model, tools, system prompt, response format and checkpointer in one call.
- **Middleware trait.** The six hooks with a defined order when several middlewares are stacked.
- **Built-in middleware.** Summarisation, human approval of tool calls, model retry and tool call limits.
- **Tool execution policy.** Parallel or sequential calls and how tool errors are returned to the model.

### Nice to have

- Multi-agent patterns: an agent used as a tool and a handoff between agents
- Model fallback middleware

## How it will be verified

- **Ordering tests:** hooks run in the documented order with several middleware stacked.
- **A scripted test for each built-in middleware**, using a fake model that returns planned responses, covering its success and failure paths.
- **Conformance:** the three reference agents are built on this agent and run in CI against scripted models, and nightly against real providers.
- **Side-by-side ports** comparing code length and clarity with equivalent agents written in Python.

## Alternatives considered

- **A fixed agent loop with configuration flags.** Easy to start, but every new need adds a flag, and combinations become untestable.
- **Callbacks instead of middleware.** Callbacks can observe but not change behaviour, and they can't wrap calls for retries or fallbacks.
- **A different agent type per pattern.** Users would need to learn several, and features couldn't be combined across them.

## Open questions

- Should hooks receive `&mut` state for simple cases, or always return updates for consistency with nodes?
- Should the summarisation middleware's prompt and threshold be tuned per model profile by default?

## Resources

- [RFP 0003: Tools and the #[tool] macro](0003-tools.md)
- [RFP 0005: The graph runtime](0005-graph-runtime.md)
- [RFP 0007: Interrupts and human in the loop](0007-interrupts.md)
- [RFP 0017: The harness for long-running agents](0017-harness.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0010-tracing.md', ARRAY['thinkgraph-0010-tg-0010']::text[], $rfp$# RFP 0010: Tracing and observability

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Observability
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-04-26
- Est. build: 2-3 weeks
- Skills: Rust, OpenTelemetry, tracing
- Discussion:
- Decision:
- Depends on: RFP 0002, RFP 0005

## Summary

OpenTelemetry instrumentation across every layer, so any existing collector or dashboard can see what an agent did: the span model, attributes, how prompt and response content is recorded, sampling and metrics.

Every layer of ThinkGraph is instrumented with OpenTelemetry. This RFP defines:
- the span model for runs, steps, nodes, model calls, tool calls and retrievals
- the attributes recorded on each span
- redaction and sampling
- how traces are exported

Lens (RFP 0018) consumes these traces, but so can any OpenTelemetry-compatible backend.

## Why this matters

When an agent misbehaves, the first question is always what happened, step by step: what the model saw, what it called, what came back, what it cost and how long it took. That needs complete, structured traces from day one, not logging added after the fact. Using OpenTelemetry means teams can send agent traces to the observability stack they already run.

## Proposed design

```mermaid
%% caption: Span tree for one agent run
flowchart TB
  RUN[graph run] --> S1[superstep 1]
  RUN --> S2[superstep 2]
  S1 --> N1[node: agent]
  N1 --> MC[model call: tokens, cost, latency]
  S2 --> N2[node: tools]
  N2 --> TC1[tool call: search]
  N2 --> TC2[tool call: fetch]
  RUN -. OTLP export .-> COL[Any OpenTelemetry collector]
```

### Span model

```
run (graph invocation)
  step N
    node: plan
      model.call (provider, model)
    node: search
      tool.call: search
        retriever.search
  step N+1
    ...
```

- Each span carries the `thread_id`, `run_id`, `checkpoint_id`, `step` and graph namespace, so traces link directly to checkpoints in Studio.
- Subgraphs and subagents appear as nested runs.

### Attributes

Spans follow the OpenTelemetry semantic conventions for generative AI wherever they apply:
- model name and provider
- request settings
- input, output and cached tokens
- finish reason
- tool name
- errors

ThinkGraph adds its own attributes under a `thinkgraph.*` prefix for graph concepts: node, step, reducers applied, interrupt payloads and middleware decisions. Cost is computed from a versioned model price table and recorded per model call.

### Content

Prompts, completions and tool arguments are recorded as span events, so they can be filtered out separately from timing data. Three settings control this:
- `content: full | truncated | none`, with a size limit for truncation
- redaction hooks, functions that run before export, so secrets and personal data never leave the process
- built-in redaction patterns for common secrets such as API keys and tokens

### Implementation

Instrumentation uses the `tracing` crate throughout, exported through `tracing-opentelemetry`. Libraries emit spans but never install a global exporter. The application chooses one: stdout, OTLP or none. That keeps ThinkGraph from fighting an application's existing tracing setup.

### Sampling

The default is head sampling with a configurable rate. A "keep on error" rule records full traces for any run that fails or is interrupted, even when its sample was dropped, by buffering spans until the run ends.

### Metrics

Alongside traces, the runtime exports OpenTelemetry metrics:
- run counts and durations
- step counts
- model call latency and tokens
- tool latency and errors
- queue depth and lease renewals (server)
- checkpoint write latency

## What we need built

### Must have

- **Span model.** Spans for runs, supersteps, nodes, model calls, tool calls and retrieval.
- **Attributes.** The generative AI semantic conventions plus ThinkGraph attributes for threads and checkpoints.
- **Content capture.** Prompts and responses recorded as events, off by default and switchable per run.
- **OTLP export.** Works with a stock collector, with no ThinkGraph code on the receiving side.

### Nice to have

- Metrics for tokens, cost, latency and errors
- A bundled, versioned model price table

## How it will be verified

- **Span tree tests:** for each reference agent, the exported span tree matches an expected snapshot of structure and attributes.
- **Redaction tests:** configured secrets never appear in exported spans, events or attributes.
- **Overhead benchmark:** instrumentation adds under a stated percentage to run latency with tracing on, and near zero with it off.
- **Interoperability:** traces render correctly in at least two common OpenTelemetry backends, as well as in Lens.

## Alternatives considered

- **A custom trace format sent only to Lens.** Simpler to design, but it locks users in and duplicates work OpenTelemetry already does.
- **Logging only.** It is unstructured, hard to correlate across steps and impossible to analyse at scale.
- **Recording full content by default.** The most useful setting for debugging, but unsafe for production data. Truncation and redaction are the safer default.

## Open questions

- How closely should we track the generative AI semantic conventions while they are still evolving, and how should attribute renames be handled?
- Should the model price table be bundled and versioned, or fetched?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [RFP 0005: The graph runtime](0005-graph-runtime.md)
- [RFP 0018: ThinkGraph Lens: traces, evaluations and monitoring](0018-lens.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0011-retrieval.md', ARRAY['thinkgraph-0005-retrieval', 'thinkgraph-0011-tg-0011']::text[], $rfp$# RFP 0011: Retrieval: documents, loaders, splitters, embeddings and vector stores

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Retrieval
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-05-10
- Est. build: 4-5 weeks
- Skills: Rust, embeddings, vector databases
- Discussion:
- Decision:
- Depends on: RFP 0002, RFP 0004

## Summary

The retrieval building blocks agents use to work with documents: loaders, splitters, embeddings, vector stores, an indexing pipeline that skips unchanged content, and retrievers including hybrid search.

This RFP defines the retrieval building blocks:
- the `Document` type
- loaders, text splitters and embedding models
- the vector store trait
- retrievers, including hybrid search and reranking
- how retrieval plugs into agents as a tool

## Why this matters

Most production agents need to read private data. Without shared traits, every integration invents its own types and users can't swap a vector store or an embedding model without rewriting their pipeline. Fast ingestion is also one place where Rust's performance is directly visible to users: parsing and chunking large corpora is CPU-bound work.

## Proposed design

```mermaid
%% caption: Indexing and retrieval
flowchart LR
  SRC[Files, web pages, databases] --> L[Loaders]
  L --> SP[Splitters]
  SP --> EM[Embeddings]
  EM --> VS[(Vector store)]
  Q[Query] --> QE[Embed query]
  QE --> VS
  VS --> RT[Retriever]
  RT --> DOCS[Ranked documents]
```

### Documents

```rust
pub struct Document {
    pub id: Option<String>,
    pub content: String,
    pub metadata: serde_json::Map<String, Value>, // source, page, offsets, custom
}
```

### Loaders

```rust
pub trait Loader: Send + Sync {
    fn load(&self) -> BoxStream<'_, Result<Document>>;
}
```

Loaders stream, so a corpus never has to fit in memory. First-party loaders: plain text, Markdown, HTML, PDF (text layer), JSON and JSON Lines, CSV, and a directory walker with glob filters. Loaders for other sources, such as Notion, Google Drive or S3, live in integration crates (RFP 0019).

### Splitters

```rust
pub trait Splitter: Send + Sync {
    fn split(&self, doc: &Document) -> Vec<Document>;
}
```

Every chunk records its parent id and character offsets in its metadata. First-party splitters:
- **Recursive character splitter:** splits on paragraphs, then lines, then sentences, then words, with a size and an overlap.
- **Token-aware splitter:** measures size in tokens, using a pluggable tokenizer.
- **Markdown-structure splitter:** keeps headings as metadata.
- **Code splitter:** splits on language-aware boundaries, using tree-sitter behind a feature flag.

### Embeddings

```rust
pub trait Embeddings: Send + Sync {
    fn embed_documents<'a>(&'a self, texts: &'a [String]) -> BoxFuture<'a, Result<Vec<Vec<f32>>>>;
    fn embed_query<'a>(&'a self, text: &'a str) -> BoxFuture<'a, Result<Vec<f32>>>;
    fn dimensions(&self) -> usize;
}
```

Batching, retry and a content-hash cache are wrappers, so every provider gets them.

### Vector stores

```rust
pub trait VectorStore: Send + Sync {
    fn upsert<'a>(&'a self, docs: Vec<Document>) -> BoxFuture<'a, Result<Vec<String>>>;
    fn delete<'a>(&'a self, ids: &'a [String]) -> BoxFuture<'a, Result<()>>;
    fn search<'a>(&'a self, q: SearchRequest) -> BoxFuture<'a, Result<Vec<ScoredDocument>>>;
}
```

`SearchRequest` holds:
- the query text or vector
- `k`
- a metadata filter, in a small portable filter language (`eq`, `in`, `range`, `and`, `or`) that each backend translates
- an optional score threshold
- the search mode: dense, keyword or hybrid

Core ships an in-memory store for tests. Production backends (pgvector, Qdrant, LanceDB and others) are integration crates.

### Indexing

The `Indexer` keeps a vector store in sync with a source. It records a content hash per document, so re-running ingestion only embeds what changed and deletes what disappeared.

### Retrievers

A `Retriever` is a `Runnable<String, Vec<Document>>` (RFP 0004). First-party retrievers:
- vector store
- hybrid: dense and keyword results merged with reciprocal rank fusion
- multi-query: the model rewrites the query several ways and the results are merged
- parent document: search small chunks, return their parent
- reranking: a cross-encoder or a model-based reranker, as a wrapper over any retriever

`retriever.as_tool("search_docs", "...")` turns any retriever into a tool for agents.

## What we need built

### Must have

- **Document type and loaders.** Text, Markdown, HTML and JSON loaders with source metadata.
- **Splitters.** Recursive character and Markdown-aware splitters with overlap.
- **Embeddings and vector store traits.** With an in-memory store and one real backend.
- **Retrievers.** Similarity search, metadata filters and maximal marginal relevance.

### Nice to have

- An indexing pipeline that skips unchanged documents
- Hybrid keyword and vector search
- PDF loading behind a feature flag

## How it will be verified

- **Splitter property tests:** chunks cover the whole document, offsets are correct, and no chunk exceeds the size limit.
- **A shared vector store conformance suite (RFP 0019):** upsert, delete, filters, `k` and score ordering, run against every backend.
- **An indexing test:** re-running over an unchanged corpus makes zero embedding calls.
- **A retrieval quality benchmark** on a public dataset, reported with the configuration so changes in recall are visible across releases.

## Alternatives considered

- **No retrieval in the framework, only in user code.** That pushes every team to rebuild the same pieces with incompatible types.
- **A single built-in vector database.** Simpler to start, but teams already have Postgres or a vector database they need to use.
- **A query language richer than the portable filter.** More powerful, but impossible to translate faithfully to every backend.

## Open questions

- Should the hybrid keyword side use an embedded engine such as tantivy by default, or rely on the backend's own keyword search?
- Should loaders for binary formats like PDF sit behind feature flags to keep the default dependency tree small?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [RFP 0004: Prompts, runnables and composition](0004-prompts-and-composition.md)
- [RFP 0012: Long-term memory store](0012-memory-store.md)
- [RFP 0019: Integrations, standard tests and packaging](0019-integrations.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0012-memory-store.md', ARRAY['thinkgraph-0012-tg-0012']::text[], $rfp$# RFP 0012: Long-term memory store

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Memory
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-05-24
- Est. build: 3-4 weeks
- Skills: Rust, Postgres, pgvector
- Discussion:
- Decision:
- Depends on: RFP 0002, RFP 0011

## Summary

Long-term memory that outlives a single thread: a namespaced key-value store with semantic search, backends, access from agents and tools, the kinds of memory an agent keeps and background extraction of memories from conversations.

This RFP defines ThinkGraph Memory:
- a namespaced key-value store with optional semantic search, for information that must outlive a single thread
- the memory tools that let agents read and write it
- the patterns for keeping memory useful over time

## Why this matters

Checkpoints remember one conversation. Agents also need to remember things across conversations: a user's preferences, facts learned about a project, instructions that worked. Without a shared store, every team bolts on its own database with its own schema, and nothing else in the stack can see it: not tools, not the server, not Studio.

## Proposed design

```mermaid
%% caption: Short-term and long-term memory
flowchart LR
  T1[Thread A] --> CK[(Checkpoints: short-term)]
  T2[Thread B] --> CK
  T1 --> ST[(Store: long-term)]
  T2 --> ST
  ST --> NS["Namespaces: user, org, agent"]
  NS --> SS[Semantic search over items]
  BG[Background extraction] --> ST
```

### The store

```rust
pub trait Store: Send + Sync {
    fn put<'a>(&'a self, ns: &'a [&'a str], key: &'a str, value: Value, opts: PutOptions) -> BoxFuture<'a, Result<()>>;
    fn get<'a>(&'a self, ns: &'a [&'a str], key: &'a str) -> BoxFuture<'a, Result<Option<Item>>>;
    fn delete<'a>(&'a self, ns: &'a [&'a str], key: &'a str) -> BoxFuture<'a, Result<()>>;
    fn search<'a>(&'a self, prefix: &'a [&'a str], q: StoreSearch) -> BoxFuture<'a, Result<Vec<SearchItem>>>;
    fn list_namespaces<'a>(&'a self, q: NamespaceQuery) -> BoxFuture<'a, Result<Vec<Vec<String>>>>;
}
```

- **Namespaces** are tuples, such as `["users", user_id, "preferences"]`, so access can be scoped by user, organisation or agent.
- **Values** are JSON objects.
- **`PutOptions`** sets which fields to embed for semantic search and an optional time to live.
- **`StoreSearch`** combines a natural-language query (semantic, when embeddings are configured), a structured filter on value fields and a limit.

### Backends

- `MemoryStore` for tests.
- `SqliteStore`, with optional local vector search.
- `PostgresStore`, using pgvector for semantic search.

The embedding model is any `Embeddings` implementation (RFP 0011).

### Access from agents

- Tools reach the store through `ToolContext` (RFP 0003).
- Nodes reach it through `NodeContext`.
- The server exposes it over HTTP (RFP 0013), so frontends and other services can read and manage memories too.

### Memory tools

Two ready-made tools let an agent manage its own memory:
- **`manage_memory`** creates, updates or deletes a memory in a configured namespace.
- **`search_memory`** finds relevant memories.

The namespace is fixed by the developer, for example per user, and filled from run configuration. The model can't write outside it.

### Kinds of memory

The docs describe three kinds and how to store each:
- **Semantic memory:** facts and profiles.
- **Episodic memory:** past experiences, such as successful examples.
- **Procedural memory:** instructions the agent can refine, stored as files that the agent edits through the harness filesystem (RFP 0017).

### Background memory extraction

A ready-made graph reads a finished conversation and decides what to remember, merging with or updating existing memories instead of duplicating them. It can run after each thread, in the background, through the server's background runs.

## What we need built

### Must have

- **Store trait.** Put, get, delete, list and search over namespaced items.
- **Backends.** In-memory and Postgres with pgvector, passing one shared test suite.
- **Access from agents.** The store available in nodes, tools and middleware.
- **Memory tools.** Ready-made tools that let an agent save and recall memories.

### Nice to have

- Background extraction of memories after a conversation
- Item versions for optimistic concurrency

## How it will be verified

- **A store conformance suite:** the same tests run against every backend, covering namespaces, filters, time to live and semantic ranking.
- **Isolation tests:** memory tools can't read or write outside their configured namespace, even when the model asks them to.
- **A memory quality benchmark:** an agent with and without memory over a sequence of sessions, measuring how often it recalls stated preferences correctly.

## Alternatives considered

- **Memory only inside checkpoints.** That doesn't work across threads, and old threads become a poor database.
- **A vector database only.** Many memories need exact lookup by key and structured filters, not just similarity.
- **Letting the model choose namespaces freely.** Convenient, but one prompt injection could read or overwrite another user's memories.

## Open questions

- Should the store support optimistic concurrency (versions per item) in the first release?
- Should background extraction ship as part of this crate or as an example?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [RFP 0011: Retrieval: documents, loaders, splitters, embeddings and vector stores](0011-retrieval.md)
- [RFP 0013: The agent server](0013-agent-server.md)
- [RFP 0017: The harness for long-running agents](0017-harness.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0013-agent-server.md', ARRAY['thinkgraph-0013-tg-0013']::text[], $rfp$# RFP 0013: The agent server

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
$rfp$),
    ('thinkgraph', '0014-cli.md', ARRAY['thinkgraph-0014-tg-0014']::text[], $rfp$# RFP 0014: CLI and project layout

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: CLI
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-06-21
- Est. build: 2-3 weeks
- Skills: Rust, clap, Docker
- Discussion:
- Decision:
- Depends on: RFP 0013

## Summary

The `thinkgraph` command-line tool: scaffold a project, run a local dev server with hot reload, and build a container image. Also fixes the standard project layout and the `thinkgraph.toml` config file.

`thinkgraph` is a command-line tool that:
- scaffolds new projects
- runs a local development server with hot reload and Studio
- builds container images
- starts a local stack with Postgres

This RFP defines its commands and the project layout it expects.

## Why this matters

The first ten minutes decide whether a developer keeps going. Going from "I have an idea" to a running agent with a debugger attached should take one command, and going from there to a deployable image should take one more. The CLI is also where conventions are set, and conventions make every ThinkGraph project look familiar.

## Proposed design

```mermaid
%% caption: From a new project to a running image
flowchart LR
  NEW[thinkgraph new] --> PRJ[Project with thinkgraph.toml]
  PRJ --> DEV[thinkgraph dev]
  DEV --> HR[Local server with hot reload]
  HR --> STU[Studio connects]
  PRJ --> BUILD[thinkgraph build]
  BUILD --> IMG[Container image]
  IMG --> RUN[Run anywhere]
```

### Commands

| Command | What it does |
| --- | --- |
| `thinkgraph new <name> --template <t>` | Creates a project from a template: `agent`, `harness`, `graph` or `rag` |
| `thinkgraph dev` | Builds and runs the server locally with an in-memory or SQLite backend, watches the source and reloads, and opens Studio connected to it |
| `thinkgraph up` | Starts the server with a local Postgres through Docker Compose, for testing production-like behaviour |
| `thinkgraph build` | Builds an OCI image: a small runtime image containing a statically linked binary |
| `thinkgraph test` | Runs `cargo test` plus the project's evaluation datasets against Lens, if configured (RFP 0018) |
| `thinkgraph run <graph> --input <json>` | Invokes a graph once from the terminal and streams the output |
| `thinkgraph doctor` | Checks the toolchain, configuration, model API keys and backend connectivity |

### Project layout

```
my-agent/
  Cargo.toml
  thinkgraph.toml        # graphs, server, store, tracing and environment settings
  src/
    main.rs              # thinkgraph::serve! { ... }
    agents/
      researcher.rs
  evals/
    researcher.jsonl     # evaluation datasets, optional
  .env.example
```

### `thinkgraph.toml`

```toml
[project]
name = "my-agent"

[graphs]
researcher = "agents::researcher::graph"

[server]
port = 8123
checkpointer = "postgres"   # memory | sqlite | postgres
store = "postgres"

[tracing]
exporter = "otlp"           # none | stdout | otlp
endpoint = "http://localhost:4317"
```

The CLI wraps `cargo`. It never replaces it. Everything it does can be done by hand, and each command prints the underlying commands with `--verbose`.

### Hot reload

`dev` rebuilds on change and restarts the server. Thread state survives restarts because the dev backend persists to SQLite. Debug builds and an incremental linker keep the edit-to-run loop short.

## What we need built

### Must have

- **`thinkgraph new`.** Templates for a minimal graph and a tool-using agent.
- **`thinkgraph.toml`.** The config format, with validation errors that point at the bad line.
- **`thinkgraph dev`.** A local server with hot reload when source files change.
- **`thinkgraph build`.** A reproducible container image for the project.

### Nice to have

- `thinkgraph up` to run the built image locally with Postgres
- Shell completions

## How it will be verified

- **Template tests:** every template builds, starts and serves a test request in CI on Linux, macOS and Windows.
- **A timed first-run test:** `new` then `dev` reaches a working agent within a stated time on reference hardware.
- **An image test:** the image built from the `agent` template runs, passes a health check and stays under a stated size.

## Alternatives considered

- **No CLI, documentation only.** It works for experts, but loses newcomers at the first friction.
- **A YAML or JSON graph definition loaded at run time.** Easier for tooling, but it gives up type safety and compile-time validation, the main reason to use Rust.
- **Building images without Docker,** with a native builder. Attractive, but it can follow later. Docker and Podman are available almost everywhere developers work.

## Open questions

- Should `thinkgraph dev` run Studio from the CLI binary or from a hosted page that connects to localhost?
- Should the CLI eventually deploy to specific platforms, or stop at building images?

## Resources

- [RFP 0013: The agent server](0013-agent-server.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0015-mcp.md', ARRAY['thinkgraph-0015-tg-0015']::text[], $rfp$# RFP 0015: Model Context Protocol support

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: MCP
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-07-05
- Est. build: 2-3 weeks
- Skills: Rust, JSON-RPC, Model Context Protocol
- Discussion:
- Decision:
- Depends on: RFP 0003, RFP 0013

## Summary

Model Context Protocol support in both directions: using tools from any MCP server inside a ThinkGraph agent, and exposing ThinkGraph graphs and tools as an MCP server.

ThinkGraph supports the Model Context Protocol in both directions:
- **As a client:** agents can use tools, resources and prompts from any MCP server.
- **As a server:** ThinkGraph tools, graphs and agents can be exposed to any MCP client, from a standalone process or from the agent server.

## Why this matters

MCP has become the common way to connect agents to tools and data. A Rust framework that can't consume MCP servers cuts its users off from a large and growing catalogue of integrations. One that can't expose itself over MCP makes ThinkGraph agents harder to use from other assistants and editors. Supporting both directions makes ThinkGraph a good citizen of that ecosystem.

## Proposed design

```mermaid
%% caption: MCP in both directions
flowchart LR
  subgraph Client side
    EXT[External MCP server] --> AD[MCP tool adapter]
    AD --> AG[ThinkGraph agent]
  end
  subgraph Server side
    GR[ThinkGraph graph or tools] --> MS[ThinkGraph MCP server]
    MS --> OC[Any MCP client]
  end
```

### Client

```rust
let mcp = McpClient::builder()
    .server("github", McpTransport::streamable_http("https://example.com/mcp").auth(oauth))
    .server("files", McpTransport::stdio("mcp-server-filesystem", ["/data"]))
    .build().await?;

let tools = mcp.tools().await?;          // Vec<Arc<dyn Tool>>, ready for an agent
```

- **Tool adaptation:** each MCP tool becomes a ThinkGraph `Tool`. Its JSON schema passes through, and calls are proxied.
- **Name collisions:** tool names are prefixed with the server name by default, such as `github.create_issue`.
- **Resources:** MCP resources can be read as documents, with a loader that implements RFP 0011's `Loader`.
- **Prompts:** MCP prompts can be fetched as `ChatPromptTemplate`s.
- **Transports:** stdio and Streamable HTTP, with OAuth for remote servers.
- **Connections:** they are reused across runs and reconnect after failures.
- **Approval:** tool results from MCP servers are treated as untrusted input, and the `HumanApproval` middleware (RFP 0009) can require approval for any MCP tool by pattern.

### Server

- **Standalone:** `McpServer::new().tool(Search).graph("researcher", graph)` serves selected tools and graphs over stdio or Streamable HTTP. A graph appears as a tool whose input schema is its input type.
- **Inside the agent server:** RFP 0013 can expose an `/mcp` endpoint that publishes chosen assistants as MCP tools, so any MCP client can call a deployed agent. Authentication reuses the server's `AuthHandler`.

### Implementation

We will build on the official Rust MCP SDK if a research spike confirms it covers the transports, auth and protocol version we need. Otherwise we will contribute the missing pieces upstream rather than maintain a fork. A separate implementation is the last resort.

## What we need built

### Must have

- **MCP client.** Connect over stdio and streamable HTTP and load the server's tools as ThinkGraph tools.
- **MCP server.** Expose a graph or a toolkit as MCP tools.
- **Transport tests.** Run both directions against a reference MCP implementation.

### Nice to have

- Resources and prompts, not only tools
- Sampling, where the server asks the client's model to generate

## How it will be verified

- **Client tests** against a reference MCP server and two widely used open-source MCP servers, over both transports.
- **Server tests:** a ThinkGraph graph exposed over MCP is called successfully from at least two independent MCP clients.
- **Security tests:** approval policies apply to MCP tools, and OAuth tokens never appear in traces (RFP 0010).
- **Spec tracking:** a test pins the supported protocol version, and failing upstream changes are reported as issues.

## Alternatives considered

- **Client only.** Covers the most common need, but leaves ThinkGraph agents invisible to other assistants and editors.
- **Our own tool protocol for remote tools.** No benefit over an existing open standard, and it would isolate the ecosystem.
- **Trusting MCP tool output.** Simpler, but MCP servers are third-party code, and their output is a common route for prompt injection.

## Open questions

- Should MCP sampling, where the server asks the client's model to generate, be supported in the first release?
- How should long-running MCP tool calls interact with checkpoints and interrupts?

## Resources

- [RFP 0003: Tools and the #[tool] macro](0003-tools.md)
- [RFP 0013: The agent server](0013-agent-server.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0016-studio.md', ARRAY[]::text[], $rfp$# RFP 0016: ThinkGraph Studio: the visual debugger

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Studio
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-07-19
- Est. build: 5-6 weeks
- Skills: TypeScript, React, graph rendering, server-sent events
- Discussion:
- Decision:
- Depends on: RFP 0006, RFP 0007, RFP 0013

## Summary

ThinkGraph Studio is a visual debugger for graphs running on a ThinkGraph Server, locally or remotely. It draws the graph, steps through runs, shows state at every checkpoint, edits state and forks from any step.

ThinkGraph Studio is a visual debugger for graphs running on a ThinkGraph Server, locally or remotely. It lets a developer:
- see the graph
- run it with inputs and watch each step
- inspect state at every checkpoint
- answer interrupts
- edit state and fork a run from any earlier point

## Why this matters

Agents are hard to debug from logs because the interesting part is how state changes between steps. Seeing the graph light up as it runs, clicking a step to see exactly what the model received, and replaying from step 4 with one field changed turns hours of print debugging into minutes. Because ThinkGraph checkpoints every step, all of this already exists in the data. Studio makes it visible.

## Proposed design

```mermaid
%% caption: How Studio connects
flowchart LR
  ST[Studio in the browser] -- OpenAPI over HTTP --> SV[ThinkGraph Server]
  SV --> GR[Graph structure]
  SV --> CK[Checkpoints and state history]
  SV --> EV[Live stream events]
  GR --> ST
  CK --> ST
  EV --> ST
```

### How it connects

Studio talks only to the agent server's public API (RFP 0013). It never links to the libraries, so it works against any compliant server, including the Go one (RFP 0020).
- `thinkgraph dev` (RFP 0014) starts a local server and opens Studio pointed at it.
- For remote servers, Studio connects with the same authentication as any API client.

### Views

| View | What it shows |
| --- | --- |
| Graph | Nodes and edges from the assistant's graph schema, including subgraphs, which can be expanded. The active node is highlighted during a run |
| Run | Input form generated from the state's JSON schema. Live stream of events per node, with tokens, tool calls and custom events |
| Thread | Every checkpoint in order. Selecting one shows the full state, what changed in that step and the next nodes |
| Interrupts | Pending interrupt payloads, rendered as approval or edit forms for the standard patterns, or as JSON otherwise |
| Fork | Edit state at any checkpoint, then resume from there as a new branch. The branches are shown side by side |
| Assistants | Configuration per assistant version, with the ability to try a run with changed configuration |

### Debugging tools

- **Breakpoints:** toggle `interrupt_before` and `interrupt_after` on any node for the current run (RFP 0007).
- **Step mode:** run one superstep at a time.
- **Trace link:** from any step, jump to the matching trace in Lens (RFP 0018), and back.
- **Export:** save a thread's checkpoints as a fixture for a regression test or a dataset example.

### Delivery

Studio is part of the shared web console with Lens (RFP 0018). It ships in two forms:
- **Embedded:** inside the CLI for local development, so it works offline.
- **Hosted:** in a Lens deployment for teams.

## What we need built

### Must have

- **Graph view.** The compiled graph drawn from the server's description, with the active node highlighted during a run.
- **Thread and state view.** Every checkpoint of a thread with the full state at that step.
- **Run controls.** Start a run, answer interrupts and set breakpoints.
- **Time travel.** Edit state at a past checkpoint and fork a new run from it.

### Nice to have

- A diff view between two checkpoints
- Fast rendering for threads with thousands of messages

## How it will be verified

- **API-only test:** Studio's full feature set works against a server it has never seen before, using only the published OpenAPI.
- **End-to-end browser tests** for each view, against the reference agents: run, inspect, interrupt, answer, fork and compare.
- **Fixture round trip:** an exported thread fixture, replayed in a test, reproduces the same checkpoints.

## Alternatives considered

- **A terminal interface.** Lightweight, but graphs and state differences are much clearer visually.
- **A desktop app.** It could work offline, but a web app embedded in the CLI already does, and it can also run in a team deployment.
- **Studio linked directly to the runtime.** Deeper access, but it would only work in-process and only for Rust.

## Open questions

- Should Studio support editing the graph's code, or deliberately stay a read, run and debug tool?
- How should Studio render very large states, such as threads with thousands of messages, without slowing down?

## Resources

- [RFP 0006: Checkpointing, persistence and time travel](0006-checkpointing.md)
- [RFP 0007: Interrupts and human in the loop](0007-interrupts.md)
- [RFP 0013: The agent server](0013-agent-server.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0017-harness.md', ARRAY['thinkgraph-0017-tg-0017']::text[], $rfp$# RFP 0017: The harness for long-running agents

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Harness
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-08-02
- Est. build: 5-6 weeks
- Skills: Rust, async, sandboxing, filesystems
- Discussion:
- Decision:
- Depends on: RFP 0009, RFP 0012

## Summary

ThinkGraph Harness packages what lets an agent work on a task for hours rather than minutes: planning, a virtual filesystem, subagents, skills, context management and sandboxes, all built as middleware on the standard agent.

ThinkGraph Harness packages the features that let an agent work on a task for hours rather than minutes. It is built from middleware on top of the standard agent (RFP 0009):
- planning
- a virtual filesystem with pluggable backends
- subagents with isolated context
- skills loaded on demand
- context management
- sandboxed code execution

It also ships a terminal coding agent as the reference application.

## Why this matters

A simple tool loop works for short tasks and falls apart on long ones. The context fills with stale tool output, the agent loses track of the plan, and one wrong step derails everything. Agents that hold up over long tasks share a small set of techniques:
- **Plan:** write the plan down and update it.
- **Use files as working memory:** keep notes and large results in files instead of the context.
- **Delegate:** hand focused subtasks to subagents with clean context.
- **Load knowledge only when needed.**

Packaging these together means teams don't rediscover them one failure at a time.

## Proposed design

```mermaid
%% caption: The harness around one agent
flowchart TB
  AG[Standard agent] --> PL[Planning: a todo list the agent maintains]
  AG --> FS[Virtual filesystem]
  AG --> SUB[Subagents with their own context]
  AG --> SK[Skills loaded on demand]
  AG --> CM[Context management: summarise and offload]
  AG --> SB[Sandbox for running code]
  FS --> MEM[(Store or disk)]
```

### Planning

The planning middleware adds a `todos` state field and a `write_todos` tool. The agent records its plan as a list of items with status (pending, in progress, done) and updates it as it works. The system prompt explains how to use it. The plan is visible in streams, Studio and Lens.

### Virtual filesystem

The filesystem middleware adds tools: `ls`, `read_file` (with offset and limit), `write_file`, `edit_file` (exact string replacement), `glob` and `grep`. They run against a `Backend` trait:

| Backend | Where files live | Use |
| --- | --- | --- |
| `StateBackend` | In graph state, checkpointed | Scratch space that travels with the thread |
| `StoreBackend` | In the memory store (RFP 0012) | Files that persist across threads |
| `LocalBackend` | Under a root directory on disk, paths confined to it | Local tools and coding agents |
| `SandboxBackend` | Inside a sandbox (below) | Untrusted execution |
| `CompositeBackend` | Routes path prefixes to other backends | For example `/memories/` to the store, the rest to state |

Large tool results are written to files automatically, and the agent gets a path and a preview instead of the full text, so the context stays small.

### Subagents

The subagent middleware adds a `task` tool. The main agent describes a subtask and picks a subagent type. The subagent:
- runs with its own fresh context and its own tools
- returns only its final answer

Subagent types are declared with a name, description, system prompt, tools and model. A general-purpose type is always available. Subagents can run in parallel, and they are subgraphs, so their checkpoints and streams nest under the parent.

### Skills

A skill is a folder containing `SKILL.md` (a name, a description and instructions), plus optional scripts and reference files. At startup, the agent sees only the names and descriptions. When a task matches, it reads the skill's full instructions with the filesystem tools. Skills can be bundled, loaded from disk or stored in the memory store.

### Context management

- The summarisation middleware (RFP 0009) compacts old turns.
- The context-editing middleware clears tool results the agent has already used.
- Prompt caching hints are added for providers that support them, so long, stable prefixes are cheap.

### Sandboxes

```rust
pub trait Sandbox: Send + Sync {
    fn exec<'a>(&'a self, cmd: ExecRequest) -> BoxFuture<'a, Result<ExecResult>>; // stdout, stderr, exit code
    fn files(&self) -> &dyn Backend;
}
```

- **First provider:** local containers through Docker or Podman, with CPU, memory, time and network limits.
- **Later providers:** microVMs and remote sandbox services.
- **An `execute` tool** is offered only when a sandbox is configured. It never runs on the host by default.

### The reference application

`thinkgraph-code` is a terminal coding agent built entirely from the harness: planning, a local filesystem confined to the project, subagents for search and review, and approval before writes and commands. It is the harness's main end-to-end test and its showcase.

## What we need built

### Must have

- **Planning middleware.** A todo list tool and the state that tracks it.
- **Virtual filesystem.** Read, write, edit, list and search files, backed by state, the store or a real directory.
- **Subagents.** Spawn an agent with its own context and return only its result.
- **Context management.** Summarise and offload large tool results before the context overflows.

### Nice to have

- Skills loaded from a folder when the agent needs them
- A container sandbox provider for running code
- The reference application running end to end

## How it will be verified

- **A long-task benchmark:** a suite of multi-hour tasks run with and without each harness feature, reporting completion rate, tokens used and cost. Features that don't help are reconsidered.
- **Backend conformance:** every filesystem backend passes the same tests, including path confinement (no `..` escapes) for `LocalBackend`.
- **Sandbox tests:** limits are enforced (time, memory, network off by default) and the host filesystem is unreachable.
- **Dogfooding:** the reference coding agent is used on the ThinkGraph repository itself, with results published.

## Alternatives considered

- **Leave these as recipes in the docs.** Every team would reimplement them slightly differently, and none of them would be well tested.
- **A separate framework for long-running agents.** It would split the ecosystem. Middleware keeps one agent type with features you add as needed.
- **Host execution by default for convenience.** Unsafe. A coding agent with shell access on the host is one prompt injection away from damage.

## Open questions

- Which microVM option should be the second sandbox provider?
- Should skills follow an existing open skill format exactly, so skills written for other agents work unchanged?

## Resources

- [RFP 0009: Agents and middleware](0009-agents-and-middleware.md)
- [RFP 0012: Long-term memory store](0012-memory-store.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0018-lens.md', ARRAY['thinkgraph-0016-lens-traces-datasets-and-evals', 'thinkgraph-0018-tg-0018']::text[], $rfp$# RFP 0018: ThinkGraph Lens: traces, evaluations and monitoring

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Lens
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-08-16
- Est. build: 6-8 weeks
- Skills: Rust, OpenTelemetry, column stores, TypeScript
- Discussion:
- Decision:
- Depends on: RFP 0010

## Summary

ThinkGraph Lens is a self-hostable platform for understanding and improving agents: a trace explorer, datasets built from runs, evaluations, experiments, a prompt registry and monitoring. It reads standard OpenTelemetry, so it works with any instrumented agent.

ThinkGraph Lens is a self-hostable platform for understanding and improving agents. It provides:
- a trace explorer
- datasets built from real traces
- offline and online evaluations
- experiment comparison
- human annotation queues
- a versioned prompt registry
- production monitoring with alerts

It receives traces over OpenTelemetry, so it works with agents built on ThinkGraph or any other stack.

## Why this matters

Agents fail in ways unit tests don't catch: a prompt change that helps one case and hurts five, a model upgrade that doubles cost, a tool that silently returns empty results. Improving agents means looking at real behaviour, turning it into test cases and measuring every change against them. Today that loop mostly depends on hosted services. Lens makes it open source and self-hosted, so teams keep their data and their traces.

## Proposed design

### Components

```mermaid
%% caption: Lens components
flowchart LR
  Agents[Agents: ThinkGraph or any OTel source] -->|OTLP| Ingest[Ingest service]
  Ingest --> Store[(Trace store)]
  Ingest --> Online[Online evaluators]
  Store --> API[Lens API]
  API --> Console[Web console]
  SDK[Lens SDK and CLI] --> API
```

- **Ingest:** an OTLP receiver that writes spans to the trace store and samples spans for online evaluation.
- **Storage:** Postgres for metadata (projects, datasets, experiments, prompts, annotations). For spans, a column-oriented store chosen for heavy write and analytical query loads (see Open questions).
- **API:** a Rust service with an OpenAPI description.
- **Console:** a web app shared with Studio (RFP 0016).
- **SDK:** a Rust crate and a CLI for datasets, experiments and prompts.

### Features

| Feature | What it does |
| --- | --- |
| Trace explorer | Search and filter runs by status, latency, cost, model, tags and metadata. View a run as a tree or timeline with inputs, outputs and tokens per step. Group runs into threads |
| Datasets | Create examples by hand, from uploads or from traces with one click. Version them, and split them into named subsets |
| Evaluators | Code evaluators (Rust functions or HTTP endpoints), model-graded evaluators with a rubric, pairwise comparison, and trajectory evaluators that check the sequence of tool calls |
| Experiments | Run an agent version over a dataset, score it with evaluators and compare against a pinned baseline, with per-example differences and aggregate deltas |
| Online evaluation | Rules that sample production traces and score them continuously, such as "grade 5% of support runs for helpfulness" |
| Annotation queues | Route traces to people for labelling and feedback. Labels flow back into datasets |
| Prompt registry | Version prompts with tags (`prod`, `staging`), compare versions and pull them at run time through RFP 0004's template loader |
| Monitoring | Dashboards for volume, errors, latency, tokens and cost. Alerts on thresholds through webhooks and email |
| Feedback API | Attach user feedback (thumbs up or down, scores, comments) to any run from your app |

### Evaluations in code

```rust
#[thinkgraph::eval(dataset = "support-v3", evaluators = [correct_tool, helpfulness])]
async fn support_agent_eval(example: Example) -> Result<AgentOutput> {
    support::graph().invoke(example.input(), &RunConfig::default()).await
}
```

`cargo test` and `thinkgraph test` run evaluations like tests. They can fail CI when a score drops below a threshold, and they report results to Lens as an experiment.

### Deployment

- **Single host:** a Docker Compose file runs everything.
- **Kubernetes:** a Helm chart is provided.
- **Access:** single sign-on, projects and role-based access control are planned for the team setting.
- **Data retention:** configurable per project.

## What we need built

### Must have

- **Trace ingest.** An OTLP endpoint that stores spans in a column store.
- **Trace explorer.** Search runs and inspect the span tree, prompts, responses, tokens and cost.
- **Datasets.** Create examples from runs or upload them.
- **Evaluations.** Run evaluators over a dataset from code and from the console, and compare experiments.

### Nice to have

- A prompt registry with versions
- Monitoring dashboards and alerts

## How it will be verified

- **Ingest load test:** sustained spans per second and query latency at stated data volumes, published per release.
- **Evaluator tests:** model-graded evaluators are checked for agreement against human labels on a public dataset, with the agreement reported.
- **End-to-end test:** a trace becomes a dataset example, an experiment runs over it, a regression is detected and the console shows the difference.
- **Compatibility test:** traces from a non-ThinkGraph OpenTelemetry source render and can be evaluated.

## Alternatives considered

- **Rely on general observability tools.** They show spans but have no datasets, evaluators, experiments or prompt management.
- **Postgres for spans too.** One less system to run, and fine at small scale. But span volume grows fast, and analytical queries over millions of spans need a column store. Postgres-only mode remains for small deployments.
- **A hosted service only.** Easier to operate, but against the program's self-hosted principle, and a non-starter for teams with sensitive data.

## Open questions

- Which column store should hold spans?
- Which language should the web console use: TypeScript, for its ecosystem and hiring pool, or Rust compiled to WebAssembly, for consistency? This RFP leans towards TypeScript and wants the debate.
- Should Lens live in its own repository from the start, or in the main workspace until it stabilises?

## Resources

- [RFP 0010: Tracing and observability](0010-tracing.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0019-integrations.md', ARRAY['thinkgraph-0019-tg-0019']::text[], $rfp$# RFP 0019: Integrations, standard tests and packaging

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Integrations
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-08-30
- Est. build: 3-4 weeks, then ongoing
- Skills: Rust, HTTP APIs, test design
- Discussion:
- Decision:
- Depends on: RFP 0002, RFP 0003, RFP 0011

## Summary

How model, embedding and vector store integrations are packaged, tested and versioned: one crate per provider, standard conformance test suites every integration must pass, recorded tests that run without network access, and the path for community integrations.

This RFP defines:
- how integrations are packaged: model providers, embeddings, vector stores, loaders and tools
- the standard test suites every integration must pass
- versioning and the minimum supported Rust version
- how community integrations fit in

## Why this matters

A framework is only as useful as what it connects to, and integrations are also the easiest way for new contributors to make a real contribution. Without shared rules and shared tests, integrations drift: one provider streams tool calls differently, another reports usage wrong, and users find out in production. Standard tests make "supports X" mean the same thing for every provider.

## Proposed design

```mermaid
%% caption: Every integration passes the same suites
flowchart LR
  P1[thinkgraph-provider-a] --> STS[Standard test suites]
  P2[thinkgraph-provider-b] --> STS
  P3[thinkgraph-qdrant] --> STS
  STS --> REC[Recorded sessions for offline CI]
  STS --> LIVE[Live tests with real keys, nightly]
  REC --> PASS[Listed as supported]
  LIVE --> PASS
```

### Packaging

- **Crate per integration:** `thinkgraph-openai`, `thinkgraph-anthropic`, `thinkgraph-google`, `thinkgraph-ollama`, `thinkgraph-qdrant`, `thinkgraph-pgvector` and so on. Each depends only on `thinkgraph-core` and, where needed, `thinkgraph-retrieval`.
- **OpenAI-compatible:** `thinkgraph-openai` also serves any OpenAI-compatible endpoint, including local model servers and the GIKSN inference engine when it exists, through a configurable base URL.
- **Feature flags:** the umbrella crate `thinkgraph` exposes first-party integrations behind flags, such as `thinkgraph = { features = ["openai", "postgres"] }`.

### Standard test suites

The `thinkgraph-standard-tests` crate provides suites that an integration runs with one macro, against a real or recorded API:

| Suite | Checks |
| --- | --- |
| Chat model | Invoke, streaming that adds up to invoke, tool calling (single, parallel, forced, none), structured output in each supported mode, image input if declared, usage reporting, stop reasons, error classification, cancellation |
| Embeddings | Dimensions, batching, determinism within a tolerance, empty input handling |
| Vector store | Upsert, delete, filters in the portable language, `k` and score ordering, hybrid mode if declared |
| Checkpoint saver | The checkpoint conformance suite (RFP 0006) |
| Store | The store conformance suite (RFP 0012) |

An integration's `ModelProfile` (RFP 0002) declares what it supports, and the suite tests exactly those capabilities. A provider can't claim tool calling without passing the tool-calling tests.

### Recorded tests

To run in CI without API keys or costs, tests replay recorded HTTP sessions. Nightly jobs run the same suites against live APIs, and failures open issues automatically.

### Versioning

- **Lockstep:** core crates (core, macros, graph, checkpoint, agents) share a version and are released together. Before 1.0, minor versions may break APIs, with migration notes.
- **Independent:** integrations are versioned independently and declare the core version range they support.
- **API checks:** `cargo-semver-checks` runs on every release to catch accidental breaking changes.
- **Minimum Rust version:** the latest stable minus two releases, raised only in a minor release with a changelog entry.

### Community integrations

- **Outside the org:** anyone can publish an integration under their own name. The recommended name is `thinkgraph-contrib-<name>` or the author's own prefix, never the bare `thinkgraph-<name>` reserved for first-party crates.
- **Listing:** integrations that pass the standard tests in public CI can be listed in the docs.
- **Adoption:** a community integration can become first-party if its maintainer agrees and a ThinkGraph maintainer takes ownership.

## What we need built

### Must have

- **Standard test suites.** For chat models, embeddings and vector stores, published as a crate integrations depend on.
- **Recorded tests.** Capture and replay provider sessions so CI runs offline.
- **First-party integrations.** One hosted model API, one local model server through the OpenAI-compatible crate, pgvector and Qdrant.
- **Packaging rules.** Crate naming, feature flags and version policy.

### Nice to have

- A community integrations index with the suites' pass status
- Nightly live runs with real keys

## How it will be verified

- Every first-party integration passes its standard suites in CI, with recorded sessions, and nightly against live APIs.
- A deliberately broken test integration fails the suites with readable messages, proving the tests catch the errors they target.
- Release dry runs confirm `cargo-semver-checks` blocks a seeded breaking change.

## Alternatives considered

- **All integrations in one crate with feature flags.** Simpler to find, but every provider's changes would force a release of everything, and compile times grow.
- **No standard tests, only per-integration tests.** Faster to start, but "supports tool calling" would mean something different everywhere.
- **Live API tests in every CI run.** The most realistic, but slow, costly and impossible for outside contributors without keys.

## Open questions

- Which providers are first-party at launch? A proposed minimum: one hosted model API, one local model server through the OpenAI-compatible crate, pgvector and Qdrant.
- How should recorded test sessions be refreshed when providers change their responses?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [RFP 0003: Tools and the #[tool] macro](0003-tools.md)
- [RFP 0011: Retrieval: documents, loaders, splitters, embeddings and vector stores](0011-retrieval.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
$rfp$),
    ('thinkgraph', '0020-spec-and-go.md', ARRAY['thinkgraph-0020-tg-0020']::text[], $rfp$# RFP 0020: The language-neutral spec and ThinkGraph for Go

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
$rfp$);

  -- A second deploy can have read the migration journal before the first committed.
  -- Only skip a complete release. Keep later dashboard edits and visibility changes.
  IF NOT EXISTS (
    SELECT FROM working_order w
    LEFT JOIN rfps r ON r.project = w.project AND r.filename = w.filename
    WHERE r.slug IS NULL
  ) THEN
    DROP TABLE working_order;
    RETURN;
  END IF;

  -- Stage the replacements under free numbers until all old numbers are clear.
  -- Moving replies and offers before deleting each predecessor keeps both foreign
  -- keys intact. Any unexpected number or public URL collision rolls everything back.
  FOR item IN SELECT * FROM working_order LOOP
    WHILE EXISTS (SELECT FROM rfps WHERE project = item.project AND left(filename, 4) = spare::text) LOOP
      spare := spare - 1;
    END LOOP;
    IF spare < 1000 THEN
      RAISE EXCEPTION 'No free temporary RFP number';
    END IF;
    temporary_filename := spare || '-working-order.md';
    temporary_slug := item.project || '-' || left(temporary_filename, -3);
    spare := spare - 1;

    INSERT INTO rfps (project, filename, slug, public_slug, markdown, revision, history)
    SELECT item.project, temporary_filename, temporary_slug, temporary_slug, item.markdown,
           coalesce(max(r.revision), 0) + 1,
           coalesce(jsonb_agg(event ORDER BY event->>'date' DESC, ordinal)
                    FILTER (WHERE event IS NOT NULL), '[]'::jsonb)
    FROM rfps r
    LEFT JOIN LATERAL jsonb_array_elements(r.history) WITH ORDINALITY AS events(event, ordinal) ON true
    WHERE r.slug = ANY(item.predecessors);

    UPDATE comments SET rfp_slug = temporary_slug WHERE rfp_slug = ANY(item.predecessors);
    UPDATE rfp_proposals SET rfp_slug = temporary_slug WHERE rfp_slug = ANY(item.predecessors);
    DELETE FROM rfps WHERE slug = ANY(item.predecessors);
    UPDATE working_order SET staged_slug = temporary_slug
      WHERE project = item.project AND filename = item.filename;
  END LOOP;

  FOR item IN SELECT * FROM working_order LOOP
    target_slug := item.project || '-' || left(item.filename, -3);
    INSERT INTO rfps (project, filename, slug, public_slug, markdown, listed, revision, history)
    SELECT item.project, item.filename, target_slug, substring(left(item.filename, -3) FROM 6),
           markdown, true, revision, history
    FROM rfps WHERE slug = item.staged_slug;

    UPDATE comments SET rfp_slug = target_slug WHERE rfp_slug = item.staged_slug;
    UPDATE rfp_proposals SET rfp_slug = target_slug WHERE rfp_slug = item.staged_slug;
    DELETE FROM rfps WHERE slug = item.staged_slug;
  END LOOP;
  DROP TABLE working_order;
END
$catalogue$;
