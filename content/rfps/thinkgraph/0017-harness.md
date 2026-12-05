# RFP 0017: The harness for long-running agents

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
