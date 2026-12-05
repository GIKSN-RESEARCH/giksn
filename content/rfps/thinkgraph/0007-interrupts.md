# RFP 0007: Interrupts and human in the loop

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
