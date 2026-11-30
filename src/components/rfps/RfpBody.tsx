import { Fragment, type ReactNode } from "react";
import { BodyBlockView } from "@/components/ProseBody";
import { renderInline } from "@/lib/inlineMarkdown";
import { readRfpBody } from "@/lib/rfps/body";
import { CopyButton } from "./CopyButton";
import { HighlightedCode } from "./HighlightedCode";
import { MermaidBlock } from "./MermaidBlock";
import { RfpToc } from "./RfpToc";

// Skip inline code so a Markdown example containing image syntax stays literal.
const imagePattern = /(?:`+)([^`\n]+)(?:`+)|!\[([^\]\n]*)\]\(([^\s)]+)(?:\s+["']([^"']*)["'])?\)/g;

function renderRfpInline(text: string): ReactNode {
  const parts: ReactNode[] = [];
  let start = 0;
  for (const match of text.matchAll(imagePattern)) {
    const [syntax, code, alt, path, caption] = match;
    if (code) continue;
    // Site Markdown can use local assets and HTTPS images.
    if (!/^\/(?!\/)|^https:\/\//i.test(path)) continue;
    const index = match.index!;
    parts.push(<Fragment key={`text-${index}`}>{renderInline(text.slice(start, index))}</Fragment>);
    parts.push(
      <span key={index} className="my-4 block">
        <picture>
          <img src={path} alt={alt} loading="lazy" decoding="async" className="block h-auto w-full" />
        </picture>
        {caption && <span className="mt-2 block text-sm text-ink-soft">{caption}</span>}
      </span>
    );
    start = index + syntax.length;
  }
  if (!parts.length) return renderInline(text);
  parts.push(<Fragment key="last">{renderInline(text.slice(start))}</Fragment>);
  return parts;
}

export function RfpBody({ body, metadata }: { body: string; metadata?: ReactNode }) {
  const { content, headings } = readRfpBody(body);
  const firstParagraph = content.findIndex(({ block }) => block.type === "paragraph");
  return (
    <>
      <div className="col-span-12 min-w-0 lg:col-span-8">
        <RfpToc headings={headings} mobile />
        <div className="prose-body rfp-prose">
          {content.map(({ block, heading }, index) => {
            if (block.type === "heading" && heading) {
              const Tag = heading.level === 2 ? "h2" : "h3";
              return (
                <Tag key={heading.id} id={heading.id} className="group scroll-mt-20 wrap-anywhere">
                  {renderInline(block.text)}
                  <CopyButton heading={heading} />
                </Tag>
              );
            }
            if (block.type === "code") {
              return block.lang === "mermaid"
                ? <MermaidBlock key={index} source={block.code} />
                : <HighlightedCode key={index} lang={block.lang} code={block.code} />;
            }
            if (block.type === "pullquote") {
              const callout = /^\*\*(Note|Warning|Decision)\*\*[:.]?\s*(.*)$/i.exec(block.text);
              if (callout) {
                return (
                  <blockquote key={index}>
                    <strong className="kicker mb-1 block not-italic">{callout[1]}</strong>
                    {renderRfpInline(callout[2])}
                  </blockquote>
                );
              }
            }
            return <BodyBlockView key={index} block={block} inline={renderRfpInline} dropcap={index === firstParagraph} />;
          })}
        </div>
      </div>
      <aside className="col-span-12 min-w-0 lg:col-span-4 lg:border-l lg:border-rule lg:pl-8">
        {metadata && <div className="mb-8">{metadata}</div>}
        <RfpToc headings={headings} />
      </aside>
    </>
  );
}
