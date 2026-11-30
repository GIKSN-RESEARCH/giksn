-- Preserve the public API slug and any copy the editor has already revised.
UPDATE products SET name = 'ThinkGraph'
WHERE slug = 'rust-agent-framework' AND name = 'Rust agent framework';
--> statement-breakpoint
UPDATE products SET tagline = 'A durable agent framework in Rust.'
WHERE slug = 'rust-agent-framework' AND tagline = 'LangChain and LangGraph concepts rebuilt in Rust.';
--> statement-breakpoint
UPDATE products SET description = 'The design for ThinkGraph covers typed messages and tools, chains, a graph runtime with checkpoints and interrupts and an agent server. A Go implementation follows.'
WHERE slug = 'rust-agent-framework' AND description = 'LangChain and LangGraph concepts rebuilt in Rust: typed messages and tools, chains, a stateful graph runtime with checkpoints and interrupts and an agent server. A Go implementation follows.';
--> statement-breakpoint
UPDATE programs SET
  tagline = replace(tagline, 'Weekly public builds of the inference engine and the agent framework.', 'Weekly public builds of the inference engine and ThinkGraph.'),
  description = replace(description, 'Weekly public builds of the inference engine and the agent framework.', 'Weekly public builds of the inference engine and ThinkGraph.')
WHERE slug = 'open-build-rust-ai-stack' AND
  (tagline LIKE '%Weekly public builds of the inference engine and the agent framework.%'
   OR description LIKE '%Weekly public builds of the inference engine and the agent framework.%');
