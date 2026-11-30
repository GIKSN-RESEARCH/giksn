"use client";

import { useEffect, useRef, useState } from "react";
import type { TocEntry } from "@/lib/rfps/body";

export function RfpToc({ headings, proposalCount, replies, showProposals }: {
  headings: TocEntry[]; proposalCount: number; replies: number; showProposals: boolean;
}) {
  const sections = headings.filter(h => h.level === 2);
  const [active, setActive] = useState(sections[0]?.id);
  const nav = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(false);
  useEffect(() => {
    const ids = headings.filter(h => h.level === 2).map(h => h.id);
    if (showProposals) ids.push("proposals");
    ids.push("conversation");
    const nodes = ids.flatMap(id => document.getElementById(id) ?? []);
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = nodes[0]?.id;
      for (const node of nodes) {
        if (node.getBoundingClientRect().top > 110) break;
        current = node.id;
      }
      setActive(current);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const resize = () => {
      if (nav.current) setFits(nav.current.offsetHeight + 120 <= window.innerHeight);
      schedule();
    };
    const observer = new ResizeObserver(resize);
    if (nav.current) observer.observe(nav.current);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", resize);
    resize();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", resize);
    };
  }, [headings, showProposals]);

  const entries = [
    ...sections.map(section => ({ ...section, prefix: section.number })),
    ...(showProposals ? [{ id: "proposals", label: `Proposals (${proposalCount})`, prefix: "↳" }] : []),
    { id: "conversation", label: `The conversation (${replies})`, prefix: "↳" },
  ];
  const list = <nav aria-label="Contents"><ul>
    {entries.map(({id, label, prefix}, i) => <li key={id} className={i === sections.length ? "mt-2 border-t border-rule pt-1" : undefined}>
      <a href={`#${id}`} aria-current={active === id ? "location" : undefined}
        className={`grid min-h-11 grid-cols-[28px_1fr] items-center gap-1 border-l-2 pl-2.5 text-sm leading-snug wrap-anywhere hover:text-accent-deep ${active === id ? "border-accent font-medium text-accent-deep" : "border-transparent text-ink-soft"}`}>
        <span aria-hidden="true" className="font-mono text-[11px]">{prefix}</span>{label}
      </a>
    </li>)}
  </ul></nav>;
  return <>
    <details className="rfp-mobile-toc border-y border-rule lg:hidden">
      <summary className="kicker cursor-pointer py-4 !text-ink-soft">Contents</summary>{list}
    </details>
    <div ref={nav} className={`rfp-desktop-toc z-1 hidden bg-paper pb-2 lg:block ${fits ? "sticky top-16" : ""}`}>
      <h2 className="kicker border-b border-rule pb-3 !text-ink-soft">Contents</h2>{list}
    </div>
  </>;
}
