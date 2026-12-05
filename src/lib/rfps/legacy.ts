// The original public paths and full storage paths identify a topic even
// when its number changes. Bare project-number references use today's index.
const renumbered = [
  ["0001-typed-messages", "0002-core-types-and-models"],
  ["0002-checkpoints", "0006-checkpointing"],
  ["0003-tg-0003", "0003-tools"],
  ["0004-tg-0004", "0004-prompts-and-composition"],
  ["0005-retrieval", "0011-retrieval"],
  ["0006-graph-runtime", "0005-graph-runtime"],
  ["0007-checkpointing-and-durable-state", "0006-checkpointing"],
  ["0008-interrupts", "0007-interrupts"],
  ["0009-streaming", "0008-streaming"],
  ["0010-tg-0010", "0010-tracing"],
  ["0011-tg-0011", "0011-retrieval"],
  ["0012-tg-0012", "0012-memory-store"],
  ["0013-tg-0013", "0013-agent-server"],
  ["0014-tg-0014", "0014-cli"],
  ["0015-tg-0015", "0015-mcp"],
  ["0016-lens-traces-datasets-and-evals", "0018-lens"],
  ["0017-tg-0017", "0017-harness"],
  ["0018-tg-0018", "0018-lens"],
  ["0019-tg-0019", "0019-integrations"],
  ["0020-tg-0020", "0020-spec-and-go"],
];

export const legacyRfpKeys = new Map<string, string>();
for (const [oldFile, newFile] of renumbered) {
  const key = "thinkgraph-" + newFile;
  legacyRfpKeys.set("thinkgraph-" + oldFile, key);
  const oldSlug = oldFile.slice(5);
  if (oldSlug !== newFile.slice(5)) legacyRfpKeys.set(oldSlug, key);
}
