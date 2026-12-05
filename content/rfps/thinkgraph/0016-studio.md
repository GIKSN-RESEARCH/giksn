# RFP 0016: ThinkGraph Studio: the visual debugger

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
