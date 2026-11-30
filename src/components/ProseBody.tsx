import type { BodyBlock, PaperSection } from "@/lib/papers";
import { normalizeSection } from "@/lib/parseBody";
import { renderInline } from "@/lib/inlineMarkdown";

export function ProseBody({ sections }: { sections: PaperSection[] }) {
  const normalizedSections = sections.map(normalizeSection);
  const firstParagraphSection = normalizedSections.findIndex((blocks) =>
    blocks.some((block) => block.type === "paragraph")
  );

  return (
    <>
      {sections.map((section, i) => {
        const blocks = normalizedSections[i];
        return (
          <section key={i} className="mb-2">
            {section.heading && <h2>{renderInline(section.heading)}</h2>}
            {blocks.map((block, j) => {
              const dropcap = i === firstParagraphSection &&
                j === blocks.findIndex((candidate) => candidate.type === "paragraph");
              return (
                <BodyBlockView key={j} block={block} dropcap={dropcap} />
              );
            })}
          </section>
        );
      })}
    </>
  );
}

export function BodyBlockView({
  block,
  dropcap,
  inline = renderInline,
}: {
  block: BodyBlock;
  dropcap?: boolean;
  inline?: typeof renderInline;
}) {
  switch (block.type) {
    case "paragraph":
      return (
        <p className={dropcap ? "dropcap" : undefined}>
          {inline(block.text)}
        </p>
      );
    case "list":
      return (
        <ul>
          {block.items.map((li, j) => (
            <li key={j}>{inline(li)}</li>
          ))}
        </ul>
      );
    case "pullquote":
      return <blockquote>{inline(block.text)}</blockquote>;
    case "heading":
      if (block.level === 4) {
        return <h4>{inline(block.text)}</h4>;
      }
      if (block.level === 3) {
        return <h3>{inline(block.text)}</h3>;
      }
      return <h2 className="!mt-[1.4em]">{inline(block.text)}</h2>;
    case "code":
      return (
        <div className="code-block">
          {block.lang && (
            <div className="code-block-lang">{block.lang}</div>
          )}
          <pre>
            <code>{block.code}</code>
          </pre>
        </div>
      );
    case "table":
      return (
        <div className="table-wrap">
          <table className="prose-table">
            <thead>
              <tr>
                {block.headers.map((cell, j) => (
                  <th
                    key={j}
                    style={{ textAlign: block.align?.[j] ?? "left" }}
                  >
                    {inline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td
                      key={ci}
                      style={{ textAlign: block.align?.[ci] ?? "left" }}
                    >
                      {inline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return null;
  }
}
