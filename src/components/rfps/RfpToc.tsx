"use client";

import { useEffect, useState } from "react";
import type { TocEntry } from "@/lib/rfps/body";

export function RfpToc({ headings, mobile = false }: { headings: TocEntry[]; mobile?: boolean }) {
  const [active, setActive] = useState(headings[0]?.id);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const nodes = headings.flatMap(({ id }) => {
      const node = document.getElementById(id);
      return node ? [node] : [];
    });
    let frame = 0;
    const update = () => {
      frame = 0;
      let id = nodes[0]?.id;
      for (const node of nodes) {
        if (node.getBoundingClientRect().top > 100) break;
        id = node.id;
      }
      setActive(id);
    };
    const schedule = () => {
      if (desktop.matches !== mobile && !frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [headings, mobile]);
  if (!headings.length) return null;

  const list = (
    <nav aria-label="Table of contents">
      <ul className="space-y-1 text-sm leading-relaxed">
        {headings.map(({ id, label, level }) => (
          <li key={id} className={level === 3 ? "pl-4" : ""}>
            <a
              href={`#${id}`}
              aria-current={id === active ? "location" : undefined}
              className={`link-underline wrap-anywhere ${id === active ? "text-ink font-semibold" : "text-ink-soft"}`}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
  return mobile ? (
    <details className="mb-5 border-y border-rule py-3 lg:hidden">
      <summary className="kicker cursor-pointer !text-ink-soft">Table of contents</summary>
      <div className="mt-3">{list}</div>
    </details>
  ) : (
    <div className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] overflow-y-auto border-t border-rule pt-5 lg:block">
      <div className="kicker mb-3 !text-ink-soft">Table of contents</div>
      {list}
    </div>
  );
}
