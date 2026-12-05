# RFP 0001: A CPU reference for the forward pass

- Status: Open for proposals
- Author: @siddharthmanjul
- Area: Model
- Created: 2026-11-30
- Opens: 2026-12-07
- Closes: 2027-09-13
- Est. build: 3-4 weeks
- Skills: Rust, linear algebra, safetensors, PyTorch
- Discussion:
- Decision:
- Depends on:

## Summary

Before any GPU kernel is written, the inference engine needs a slow, simple and correct Qwen3 forward pass on the CPU in plain Rust. Every later kernel is checked against it, layer by layer, so when two implementations disagree we can find the first layer where they diverge.

This RFP defines the reference model: loading weights, tokenizing, the transformer layers, a naive KV cache, greedy decoding and the tools that compare our tensors with a known-good reference.

## Why this matters

GPU kernels fail quietly. A wrong stride or an off-by-one in RoPE still produces fluent-looking text, just worse text. Without a trusted reference, the only test is "the output looks right", which catches almost nothing.

A CPU reference written for clarity, not speed, gives every later piece (CUDA kernels, the paged KV cache, batching, quantization) something exact to be compared against. It is also the easiest way for a new contributor to learn how the model works: every operation is a readable Rust function.

## Proposed design

### Scope

- **Model:** Qwen3 dense models, starting with the smallest checkpoint so tests run on a laptop.
- **Precision:** f32 everywhere. bf16 weights are converted to f32 on load.
- **Speed:** not a goal. Single-threaded is acceptable. Clarity wins every trade-off.

### The forward pass

```mermaid
%% caption: One forward pass, with the points where tensors are compared
flowchart TB
  TOK[Tokenizer: text to token ids] --> EMB[Token embedding]
  EMB --> L["Decoder layer x N"]
  subgraph Layer
    N1[RMSNorm] --> ATT["Attention: QKV projection, QK norm, RoPE, grouped-query attention"]
    ATT --> R1[Residual add]
    R1 --> N2[RMSNorm]
    N2 --> MLP["MLP: gate and up projection, SiLU, down projection"]
    MLP --> R2[Residual add]
  end
  L --> FN[Final RMSNorm]
  FN --> LM[LM head]
  LM --> LG[Logits]
  LG --> SM[Greedy pick of the next token]
  L -. dump per layer .-> CMP[Compare with golden tensors]
```

### Crate layout

| Crate | What it holds |
| --- | --- |
| `ie-tensor` | A minimal f32 tensor: shape, strides, matmul, elementwise ops, softmax. No external tensor library. |
| `ie-model` | Config parsing, safetensors loading, the Qwen3 layers and the forward pass |
| `ie-ref` | A CLI: `ie-ref generate` and `ie-ref compare` |

### Weights and tokenizer

- Weights load from the model's safetensors files using its `config.json`. Missing or mismatched tensors fail with the tensor's name and expected shape.
- Tokenization uses the model's own tokenizer file through an existing tokenizer crate. Writing a tokenizer is out of scope.

### KV cache

A plain per-layer `Vec` of keys and values that grows by one position per generated token. The paged cache comes later in its own RFP and will be tested against this one.

### Golden tensors and comparison

- A small Python script in `tools/golden/` runs the same model in PyTorch and writes the input ids, every layer's output and the final logits for a fixed set of prompts.
- `ie-ref compare` runs our forward pass on the same prompts and reports, for each layer, the maximum absolute and relative error. It stops at the first layer outside tolerance and prints which operation inside it disagrees.

> **Guarantee.** Every later kernel in the engine is accepted only when `ie-ref compare` passes against it.

## What we need built

### Must have

- **Tensor basics.** `ie-tensor` with matmul, add, multiply, softmax, RMSNorm and SiLU, each with unit tests against hand-computed values.
- **Weight loading.** Config parsing and safetensors loading into named f32 tensors with clear shape errors.
- **Qwen3 layers.** Embedding, RMSNorm, attention with QK norm, RoPE and grouped-query attention, the MLP and the LM head.
- **Generation.** A naive KV cache and greedy decoding behind `ie-ref generate`.
- **Golden comparison.** The PyTorch dump script and `ie-ref compare` with per-layer error reports.

### Nice to have

- Top-k and temperature sampling
- Multi-threaded matmul behind a flag, as long as results stay bit-identical to the single-threaded path

## How it will be verified

- **Per-layer match.** On 20 fixed prompts, every layer's output matches the PyTorch reference within 1e-4 absolute error in f32.
- **Greedy match.** For the same prompts, the first 64 greedily generated tokens are identical to the reference.
- **Unit tests.** Each tensor operation is tested against hand-computed values, including non-square and single-row shapes.
- **Error messages.** A test loads a deliberately wrong weight file and checks the error names the tensor and both shapes.

## Alternatives considered

- **Start directly on the GPU.** Faster to something that runs, but with nothing to compare against, kernel bugs show up as slightly worse text and are found late.
- **Use an existing Rust tensor library for the reference.** Less code to write, but the reference would then share that library's bugs and hide the arithmetic we want contributors to read.
- **Compare only final logits.** Simpler, but it says that something is wrong without saying where.

## Open questions

- Which Qwen3 checkpoint should be the default for CI, given download size and runner memory?
- Should golden tensors be stored in the repository with Git LFS or regenerated in CI from a pinned PyTorch version?
- Is 1e-4 the right tolerance for f32, or should it differ for attention and the MLP?

## Resources

- [DS-001: Inside the inference engine we're building](https://www.giksn.com/ds/inside-the-inference-engine-we-re-building)
- [HW-001: The roofline of LLM inference](https://www.giksn.com/hw/the-roofline-of-llm-inference-and-what-it-asks-of-our-engine)
- [UP-002: How we'll build it in public](https://www.giksn.com/up/how-we-ll-build-it-in-public)
