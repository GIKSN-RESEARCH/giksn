# RFP 0011: Retrieval: documents, loaders, splitters, embeddings and vector stores

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Retrieval
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-05-10
- Est. build: 4-5 weeks
- Skills: Rust, embeddings, vector databases
- Discussion:
- Decision:
- Depends on: RFP 0002, RFP 0004

## Summary

The retrieval building blocks agents use to work with documents: loaders, splitters, embeddings, vector stores, an indexing pipeline that skips unchanged content, and retrievers including hybrid search.

This RFP defines the retrieval building blocks:
- the `Document` type
- loaders, text splitters and embedding models
- the vector store trait
- retrievers, including hybrid search and reranking
- how retrieval plugs into agents as a tool

## Why this matters

Most production agents need to read private data. Without shared traits, every integration invents its own types and users can't swap a vector store or an embedding model without rewriting their pipeline. Fast ingestion is also one place where Rust's performance is directly visible to users: parsing and chunking large corpora is CPU-bound work.

## Proposed design

```mermaid
%% caption: Indexing and retrieval
flowchart LR
  SRC[Files, web pages, databases] --> L[Loaders]
  L --> SP[Splitters]
  SP --> EM[Embeddings]
  EM --> VS[(Vector store)]
  Q[Query] --> QE[Embed query]
  QE --> VS
  VS --> RT[Retriever]
  RT --> DOCS[Ranked documents]
```

### Documents

```rust
pub struct Document {
    pub id: Option<String>,
    pub content: String,
    pub metadata: serde_json::Map<String, Value>, // source, page, offsets, custom
}
```

### Loaders

```rust
pub trait Loader: Send + Sync {
    fn load(&self) -> BoxStream<'_, Result<Document>>;
}
```

Loaders stream, so a corpus never has to fit in memory. First-party loaders: plain text, Markdown, HTML, PDF (text layer), JSON and JSON Lines, CSV, and a directory walker with glob filters. Loaders for other sources, such as Notion, Google Drive or S3, live in integration crates (RFP 0019).

### Splitters

```rust
pub trait Splitter: Send + Sync {
    fn split(&self, doc: &Document) -> Vec<Document>;
}
```

Every chunk records its parent id and character offsets in its metadata. First-party splitters:
- **Recursive character splitter:** splits on paragraphs, then lines, then sentences, then words, with a size and an overlap.
- **Token-aware splitter:** measures size in tokens, using a pluggable tokenizer.
- **Markdown-structure splitter:** keeps headings as metadata.
- **Code splitter:** splits on language-aware boundaries, using tree-sitter behind a feature flag.

### Embeddings

```rust
pub trait Embeddings: Send + Sync {
    fn embed_documents<'a>(&'a self, texts: &'a [String]) -> BoxFuture<'a, Result<Vec<Vec<f32>>>>;
    fn embed_query<'a>(&'a self, text: &'a str) -> BoxFuture<'a, Result<Vec<f32>>>;
    fn dimensions(&self) -> usize;
}
```

Batching, retry and a content-hash cache are wrappers, so every provider gets them.

### Vector stores

```rust
pub trait VectorStore: Send + Sync {
    fn upsert<'a>(&'a self, docs: Vec<Document>) -> BoxFuture<'a, Result<Vec<String>>>;
    fn delete<'a>(&'a self, ids: &'a [String]) -> BoxFuture<'a, Result<()>>;
    fn search<'a>(&'a self, q: SearchRequest) -> BoxFuture<'a, Result<Vec<ScoredDocument>>>;
}
```

`SearchRequest` holds:
- the query text or vector
- `k`
- a metadata filter, in a small portable filter language (`eq`, `in`, `range`, `and`, `or`) that each backend translates
- an optional score threshold
- the search mode: dense, keyword or hybrid

Core ships an in-memory store for tests. Production backends (pgvector, Qdrant, LanceDB and others) are integration crates.

### Indexing

The `Indexer` keeps a vector store in sync with a source. It records a content hash per document, so re-running ingestion only embeds what changed and deletes what disappeared.

### Retrievers

A `Retriever` is a `Runnable<String, Vec<Document>>` (RFP 0004). First-party retrievers:
- vector store
- hybrid: dense and keyword results merged with reciprocal rank fusion
- multi-query: the model rewrites the query several ways and the results are merged
- parent document: search small chunks, return their parent
- reranking: a cross-encoder or a model-based reranker, as a wrapper over any retriever

`retriever.as_tool("search_docs", "...")` turns any retriever into a tool for agents.

## What we need built

### Must have

- **Document type and loaders.** Text, Markdown, HTML and JSON loaders with source metadata.
- **Splitters.** Recursive character and Markdown-aware splitters with overlap.
- **Embeddings and vector store traits.** With an in-memory store and one real backend.
- **Retrievers.** Similarity search, metadata filters and maximal marginal relevance.

### Nice to have

- An indexing pipeline that skips unchanged documents
- Hybrid keyword and vector search
- PDF loading behind a feature flag

## How it will be verified

- **Splitter property tests:** chunks cover the whole document, offsets are correct, and no chunk exceeds the size limit.
- **A shared vector store conformance suite (RFP 0019):** upsert, delete, filters, `k` and score ordering, run against every backend.
- **An indexing test:** re-running over an unchanged corpus makes zero embedding calls.
- **A retrieval quality benchmark** on a public dataset, reported with the configuration so changes in recall are visible across releases.

## Alternatives considered

- **No retrieval in the framework, only in user code.** That pushes every team to rebuild the same pieces with incompatible types.
- **A single built-in vector database.** Simpler to start, but teams already have Postgres or a vector database they need to use.
- **A query language richer than the portable filter.** More powerful, but impossible to translate faithfully to every backend.

## Open questions

- Should the hybrid keyword side use an embedded engine such as tantivy by default, or rely on the backend's own keyword search?
- Should loaders for binary formats like PDF sit behind feature flags to keep the default dependency tree small?

## Resources

- [RFP 0002: Core types, messages and chat models](0002-core-types-and-models.md)
- [RFP 0004: Prompts, runnables and composition](0004-prompts-and-composition.md)
- [RFP 0012: Long-term memory store](0012-memory-store.md)
- [RFP 0019: Integrations, standard tests and packaging](0019-integrations.md)
- [RFP 0001: ThinkGraph architecture and product map](0001-framework-architecture.md)
- [AI-001: Designing an agent framework in Rust](https://www.giksn.com/ai/designing-an-agent-framework-in-rust)
