# RFP 0001: Typed messages between graph nodes

- Status: Draft
- Created: 2026-11-30

## Summary

A ThinkGraph node needs to tell the next node whether it produced text, requested a tool or returned a tool result. This draft proposes a Rust message type that makes those three cases explicit.

## Message boundary

Consider two tool calls in the same turn. If both return plain text, the next node has to guess which result belongs to which call. The proposed interface would give each call an identifier and require the result to carry that identifier back.

```mermaid
flowchart LR
    Node[Graph node] -->|Tool call| Tool[Tool runner]
    Tool -->|Tool result| Next[Next node]
```

| Message | Required fields | What a reader can recover |
| --- | --- | --- |
| Text | Content | The text a node produced |
| Tool call | Call ID, tool name, arguments | Which tool the node requested |
| Tool result | Call ID, outcome | Which request the result answers |

### Sketch in Rust

```rust
enum Message {
    Text(String),
    ToolCall { id: CallId, name: String, args: Value },
    ToolResult { id: CallId, outcome: Result<Value, ToolError> },
}
```

The names above are proposed API names. One open question is whether tools should accept a common value type or declare a typed argument structure at registration.

## How to check it

A first test would issue two calls to the same tool, then return their results in reverse order. Each result should still match its own request. A second test would encode a failed call and check that a reader can distinguish the error from a successful tool that returned an empty string.

> **Note** Persistence and recovery belong in the [checkpoint proposal](0002-checkpoints.md).
