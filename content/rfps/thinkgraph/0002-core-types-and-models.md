# RFP 0002: Core types, messages and chat models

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
