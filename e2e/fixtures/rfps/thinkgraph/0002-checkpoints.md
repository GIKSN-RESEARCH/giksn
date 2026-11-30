# RFP 0002: Checkpoints between graph steps

- Status: Draft
- Created: 2026-11-30
- Depends on: RFP 0001

## Summary

A run might stop after one graph node finishes and before the next starts. This draft proposes a checkpoint that records the completed step, its messages and the next node so a caller can resume the run.

## What to save

The proposed record would hold a run identifier, a step number, the next node and the [typed messages](0001-typed-messages.md) produced by the completed step. A reader should be able to load one complete record without having to assemble pieces from separate writes.

### Tool calls in flight

Suppose a tool sends an email just before the process stops. Replaying the call could send it twice. The checkpoint would need to distinguish a recorded tool result from an outstanding call whose outcome the runtime cannot know.

## How to check it

Stop a two-node run immediately after the first checkpoint. On restart, verify that the second node receives the original messages and that the first node does not run again. Repeat with a pending tool call and inspect what the caller sees before deciding whether to retry it.
