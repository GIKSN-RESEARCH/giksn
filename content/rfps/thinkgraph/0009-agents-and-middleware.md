# RFP 0009: Agents and middleware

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
