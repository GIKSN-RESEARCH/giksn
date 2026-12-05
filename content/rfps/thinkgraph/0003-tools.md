# RFP 0003: Tools and the #[tool] macro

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
