# RFP 0019: Integrations, standard tests and packaging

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
