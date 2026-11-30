"use client";

import { useEffect, useRef, useState } from "react";


async function loadMermaid() {
  const { default: mermaid } = await import("mermaid");
  const palette = getComputedStyle(document.documentElement);
  const ink = palette.getPropertyValue("--ink").trim();
  const paper = palette.getPropertyValue("--paper").trim();
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    htmlLabels: false,
    theme: "base",
    themeVariables: {
      fontFamily: getComputedStyle(document.body).fontFamily,
      primaryColor: paper,
      primaryTextColor: ink,
      primaryBorderColor: ink,
      secondaryColor: paper,
      tertiaryColor: paper,
      lineColor: ink,
      textColor: ink,
      edgeLabelBackground: paper,
      clusterBkg: paper,
      clusterBorder: ink,
    },
    flowchart: { useMaxWidth: false },
  });
  return mermaid;
}

let library: ReturnType<typeof loadMermaid> | undefined;
let nextDiagramId = 1;

export function DiagramFigure({ source, svg, number = 1 }: { source: string; svg?: string; number?: number }) {
  const [showSource, setShowSource] = useState(false);
  const caption = /^%%\s*caption:\s*(.+)$/i.exec(source.split("\n", 1)[0])?.[1];
  return <figure className="code-block rfp-figure">
    {svg && <div className="rfp-diagram overflow-x-auto bg-paper p-4" dangerouslySetInnerHTML={{ __html: svg }} />}
    {(!svg || showSource) && <div>
      <div className="code-block-lang">Diagram</div><pre><code>{source}</code></pre>
    </div>}
    <figcaption className="code-block-lang flex min-h-11 items-center justify-between gap-3 border-t border-rule">
      <span>{caption ? `Figure ${number} · ${caption}` : "Diagram"}</span>
      {svg && <button type="button" className="min-h-11 shrink-0 text-ink-soft link-underline" aria-expanded={showSource}
        onClick={() => setShowSource(!showSource)}>{showSource ? "Hide source" : "View source"}</button>}
    </figcaption>
  </figure>;
}

export function MermaidBlock({ source, number }: { source: string; number?: number }) {
  const container = useRef<HTMLDivElement>(null);
  const [graphic, setGraphic] = useState<{ source: string; svg: string }>();
  useEffect(() => {
    let cancelled = false;
    async function draw() {
      try {
        library ??= loadMermaid().catch((error: unknown) => {
          library = undefined;
          throw error;
        });
        const mermaid = await library;
        await document.fonts.ready;
        if (cancelled) return;
        const { svg } = await mermaid.render(`rfp-diagram-${nextDiagramId++}`, source.replace(/^%%\s*caption:.*\n/i, ""));
        if (cancelled) return;
        // Some diagram types emit width="100%". Keep the intrinsic viewBox
        // dimensions so narrow screens scroll instead of squeezing labels.
        const image = new DOMParser().parseFromString(svg, "text/html").querySelector("svg");
        if (!image) return;
        const [, , width, height] = (image.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
        if (width > 0 && height > 0) {
          image.setAttribute("width", String(width));
          image.setAttribute("height", String(height));
          image.style.removeProperty("max-width");
        }
        setGraphic({ source, svg: image.outerHTML });
      } catch {
        // The server-rendered, copyable source remains readable on a render or network error.
      }
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        void draw();
      }
    }, { rootMargin: "64px" });
    if (container.current) observer.observe(container.current);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [source]);

  return (
    <div ref={container}>
      <DiagramFigure source={source} number={number} svg={graphic?.source === source ? graphic.svg : undefined} />
    </div>
  );
}
