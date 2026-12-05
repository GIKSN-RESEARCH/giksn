# RFP 0012: Long-term memory store

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Memory
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-05-24
- Est. build: 3-4 weeks
- Skills: Rust, Postgres, pgvector
- Discussion:
- Decision:
- Depends on: RFP 0002, RFP 0011

## Summary

Long-term memory that outlives a single thread: a namespaced key-value store with semantic search, backends, access from agents and tools, the kinds of memory an agent keeps and background extraction of memories from conversations.

This RFP defines ThinkGraph Memory:
- a namespaced key-value store with optional semantic search, for information that must outlive a single thread
- the memory tools that let agents read and write it
- the patterns for keeping memory useful over time

## Why this matters

Checkpoints remember one conversation. Agents also need to remember things across conversations: a user's preferences, facts learned about a project, instructions that worked. Without a shared store, every team bolts on its own database with its own schema, and nothing else in the stack can see it: not tools, not the server, not Studio.

## Proposed design

```mermaid
%% caption: Short-term and long-term memory
flowchart LR
  T1[Thread A] --> CK[(Checkpoints: short-term)]
  T2[Thread B] --> CK
  T1 --> ST[(Store: long-term)]
  T2 --> ST
  ST --> NS["Namespaces: user, org, agent"]
  NS --> SS[Semantic search over items]
  BG[Background extraction] --> ST
```

### The store

```rust
pub trait Store: Send + Sync {
    fn put<'a>(&'a self, ns: &'a [&'a str], key: &'a str, value: Value, opts: PutOptions) -> BoxFuture<'a, Result<()>>;
    fn get<'a>(&'a self, ns: &'a [&'a str], key: &'a str) -> BoxFuture<'a, Result<Option<Item>>>;
    fn delete<'a>(&'a self, ns: &'a [&'a str], key: &'a str) -> BoxFuture<'a, Result<()>>;
    fn search<'a>(&'a self, prefix: &'a [&'a str], q: StoreSearch) -> BoxFuture<'a, Result<Vec<SearchItem>>>;
    fn list_namespaces<'a>(&'a self, q: NamespaceQuery) -> BoxFuture<'a, Result<Vec<Vec<String>>>>;
}
```

- **Namespaces** are tuples, such as `["users", user_id, "preferences"]`, so access can be scoped by user, organisation or agent.
- **Values** are JSON objects.
- **`PutOptions`** sets which fields to embed for semantic search and an optional time to live.
- **`StoreSearch`** combines a natural-language query (semantic, when embeddings are configured), a structured filter on value fields and a limit.

### Backends

- `MemoryStore` for tests.
- `SqliteStore`, with optional local vector search.
- `PostgresStore`, using pgvector for semantic search.

The embedding model is any `Embeddings` implementation (RFP 0011).

### Access from agents

- Tools reach the store through `ToolContext` (RFP 0003).
- Nodes reach it through `NodeContext`.
- The server exposes it over HTTP (RFP 0013), so frontends and other services can read and manage memories too.

### Memory tools

Two ready-made tools let an agent manage its own memory:
- **`manage_memory`** creates, updates or deletes a memory in a configured namespace.
- **`search_memory`** finds relevant memories.

The namespace is fixed by the developer, for example per user, and filled from run configuration. The model can't write outside it.

### Kinds of memory

The docs describe three kinds and how to store each:
- **Semantic memory:** facts and profiles.
- **Episodic memory:** past experiences, such as successful examples.
- **Procedural memory:** instructions the agent can refine, stored as files that the agent edits through the harness filesystem (RFP 0017).

### Background memory extraction

A ready-made graph reads a finished conversation and decides what to remember, merging with or updating existing memories instead of duplicating them. It can run after each thread, in the background, through the server's background runs.

## What we need built

### Must have

- **Store trait.** Put, get, delete, list and search over namespaced items.
- **Backends.** In-memory and Postgres with pgvector, passing one shared test suite.
- **Access from agents.** The store available in nodes, tools and middleware.
- **Memory tools.** Ready-made tools that let an agent save and recall memories.

### Nice to have

- Background extraction of memories after a conversation
- Item versions for optimistic concurrency

## How it will be verified

- **A store conformance suite:** the same tests run against every backend, covering namespaces, filters, time to live and semantic ranking.
- **Isolation tests:** memory tools can't read or write outside their configured namespace, even when the model asks them to.
- **A memory quality benchmark:** an agent with and without memory over a sequence of sessions, measuring how often it recalls stated preferences correctly.

## Alternatives considered

- **Memory only inside checkpoints.** That doesn't work across threads, and old threads become a poor database.
- **A vector database only.** Many memories need exact lookup by key and structured filters, not just similarity.
- **Letting the model choose namespaces freely.** Convenient, but one prompt injection could read or overwrite another user's memories.

## Open questions

- Should the store support optimistic concurrency (versions per item) in the first release?
- Should background extraction ship as part of this crate or as an example?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [RFP 0011: Retrieval: documents, loaders, splitters, embeddings and vector stores](0011-retrieval.md)
- [RFP 0013: The agent server](0013-agent-server.md)
- [RFP 0017: The harness for long-running agents](0017-harness.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
