import { Fragment, type ReactNode } from "react";
import { BodyBlockView } from "@/components/ProseBody";
import { renderInline } from "@/lib/inlineMarkdown";
import { readRfpBody } from "@/lib/rfps/body";
import { CopyButton } from "./CopyButton";
import { HighlightedCode } from "./HighlightedCode";
import { MermaidBlock } from "./MermaidBlock";
import type { Rfp } from "@/lib/rfps/types";
import type { RfpList, TocEntry } from "@/lib/rfps/body";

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

export function RfpHeading({ heading, hidden = false, count }: {
  heading: TocEntry; hidden?: boolean; count?: number;
}) {
  const Tag = heading.level === 2 ? "h2" : "h3";
  return <Tag id={heading.id} className={hidden ? "sr-only scroll-mt-20" : "group rfp-section-heading scroll-mt-20 wrap-anywhere"}>
    {heading.number && <span aria-hidden="true" className="mr-3 align-baseline font-mono text-[12px] font-medium tracking-[0.12em] text-accent-deep">{heading.number}</span>}
    {renderInline(heading.label)}
    {!hidden && <CopyButton heading={heading} />}
    {!hidden && count !== undefined && count > 0 && <a href={`?on=${encodeURIComponent(heading.id)}#conversation`} className="ml-1 inline-flex min-h-11 items-center font-mono text-[11px] font-normal text-accent-deep link-underline">{count} {count === 1 ? "reply" : "replies"}</a>}
  </Tag>;
}

type Resource = Pick<Rfp, "slug" | "storageSlug" | "project" | "number" | "id" | "title">;

function List({ list, renderItem = renderRfpInline, className }: {
  list: RfpList; renderItem?: (text: string) => ReactNode; className?: string;
}) {
  const items = list.items.map(({ text, nested }, index) => <li key={index}>
    {renderItem(text)}
    {nested.map((child, j) => <List key={j} list={child} renderItem={renderItem} />)}
  </li>);
  return list.start === undefined ? <ul className={className}>{items}</ul>
    : <ol className="rfp-steps" start={list.start}>{items}</ol>;
}

function Resources({ list, resources, dependsOn, unblocks }: {
  list: RfpList; resources: Resource[]; dependsOn: string[]; unblocks: string[];
}) {
  function resourceLink(item: string) {
    const link = /^\[(?:[^\[\]]|\[[^\[\]]*\])+\]\(\/rfps\/([^/#?)]+)([?#][^)]*)?\)$/.exec(item);
    if (!link) return renderRfpInline(item);
    const [, target, suffix = ""] = link;
    const rfp = resources.find(r => [r.slug, r.storageSlug, r.project + "-" + r.number].includes(target));
    if (!rfp) return renderRfpInline(item);
    const tag = dependsOn.includes(rfp.id) ? "Depends on" : unblocks.includes(rfp.id) ? "Builds on this" : null;
    return <>
      <a className="link-underline" href={"/rfps/" + rfp.slug + suffix}>
        <span className="mr-2 font-mono text-xs text-accent-deep">{rfp.id}</span>{rfp.title}
      </a>
      {tag && <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-soft">{tag}</span>}
    </>;
  }
  return <List list={list} className="rfp-resources" renderItem={resourceLink} />;
}

function contextualBlocks(content: ReturnType<typeof readRfpBody>["content"]) {
  let section = "";
  let subsection = "";
  let figure = 0;
  return content.map(item => {
    if (item.heading?.level === 2) {
      section = item.heading.label.toLowerCase();
      subsection = "";
    } else if (item.heading) {
      subsection = item.heading.label.toLowerCase();
    }
    if (item.block.type === "code" && item.block.lang === "mermaid") figure++;
    return { ...item, section, subsection, figure };
  });
}

export function RfpBody({ body, parsed = readRfpBody(body), counts = {}, resources = [], dependsOn = [], unblocks = [] }: {
  body: string; parsed?: ReturnType<typeof readRfpBody>; counts?: Record<string, number>;
  resources?: Resource[]; dependsOn?: string[]; unblocks?: string[];
}) {
  const sections = parsed.headings.filter(h => h.level === 2);
  const firstParagraph = parsed.content.findIndex(({block}) => block.type === "paragraph");
  return <div className="prose-body rfp-prose min-w-0">
    {contextualBlocks(parsed.content).map(({block, heading, questions, filename, section, subsection, figure}, i) => {
      if (heading) {
        return <RfpHeading key={heading.id} heading={heading} hidden={heading === sections[0]} count={counts[heading.id]} />;
      }
      if (block.type === "code") {
        return block.lang === "mermaid" ? <MermaidBlock key={i} source={block.code} number={figure} />
          : <HighlightedCode key={i} lang={block.lang} filename={filename} code={block.code} />;
      }
      if (block.type === "pullquote" && /^\*\*[^*]+\*\*/.test(block.text)) {
        return <blockquote key={i} className="rfp-callout"><span aria-hidden="true" className="text-accent-deep font-bold">!</span><span>{renderRfpInline(block.text)}</span></blockquote>;
      }
      if (questions?.length) return <ol key={i} className="rfp-questions">
        {questions.map(q => <li id={q.id} key={q.id} className="grid scroll-mt-20 grid-cols-[28px_minmax(0,1fr)] items-baseline gap-x-2 border-t border-rule sm:grid-cols-[32px_minmax(0,1fr)_auto]">
          <span className="font-mono text-xs text-accent-deep">{q.label}</span>
          <div className="wrap-anywhere py-2.5">
            {renderRfpInline(q.text)}
            {q.nested.map((list, index) => <List key={index} list={list} />)}
          </div>
          <a className="col-start-2 inline-flex min-h-11 items-center font-mono text-[10px] uppercase tracking-widest text-ink-soft link-underline sm:col-start-auto" href={`?on=${q.id}#conversation`}>
            {counts[q.id] ?? 0} {counts[q.id] === 1 ? "reply" : "replies"}
          </a>
        </li>)}
      </ol>;
      if (section === "resources" && block.type === "list") {
        return <Resources key={i} list={block} resources={resources} dependsOn={dependsOn} unblocks={unblocks} />;
      }
      if (block.type === "list") {
        return <List key={i} list={block} className={subsection === "nice to have" ? "rfp-optional" : undefined} />;
      }
      return <BodyBlockView key={i} block={block} inline={renderRfpInline} dropcap={i === firstParagraph && section === sections[0]?.label.toLowerCase()} />;
    })}
  </div>;
}
