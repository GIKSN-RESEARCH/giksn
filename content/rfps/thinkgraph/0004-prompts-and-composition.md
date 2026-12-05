# RFP 0004: Prompts, runnables and composition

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
