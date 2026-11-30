# RFP 0001: A CPU reference for the forward pass

- Status: Draft
- Created: 2026-11-30

## Summary

Before moving a Qwen3 forward pass onto the GPU, we propose a small CPU reference in Rust. It would let us compare intermediate tensors and locate the first layer where two implementations disagree.

## Comparison points

For one fixed set of weights and input token IDs, the reference would record selected tensors in a stable order. A second implementation could then compare its outputs one stage at a time.

```mermaid
flowchart LR
    Input[Token IDs] --> Embed[Embedding]
    Embed --> Block[Decoder blocks]
    Block --> Output[Logits]
```

| Stage | Values to compare |
| --- | --- |
| Embedding | The vector for each input token |
| Decoder block | The hidden state after the block |
| Output | The logits for the next token |

### Acceptance check

A test would run the same short prompt twice with fixed weights and compare each recorded shape and value. Reviewers would choose a numerical tolerance for the reference dtype before comparing a GPU implementation.

## Open question

Should the smallest test fixture use hand-checked weights, or a slice of a published checkpoint? A hand-checked fixture would be easier to debug. A checkpoint slice would better reflect the ranges we expect in a real model.
