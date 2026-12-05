# RFP 0010: Tracing and observability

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
