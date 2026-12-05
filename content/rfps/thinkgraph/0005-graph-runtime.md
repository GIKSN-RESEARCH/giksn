# RFP 0005: The graph runtime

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
