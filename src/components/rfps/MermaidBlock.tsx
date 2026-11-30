"use client";

import { useEffect, useRef, useState } from "react";
import { CopyButton } from "./CopyButton";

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

export function DiagramFigure({ source, svg }: { source: string; svg?: string }) {
  return (
    <figure className="code-block">
      <figcaption className="code-block-lang flex items-center justify-between gap-3">
        <span>Diagram</span>
        <CopyButton text={source} />
      </figcaption>
      {svg ? (
        <div className="rfp-diagram overflow-x-auto bg-paper p-4" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <pre><code>{source}</code></pre>
      )}
    </figure>
  );
}

export function MermaidBlock({ source }: { source: string }) {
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
        const { svg } = await mermaid.render(`rfp-diagram-${nextDiagramId++}`, source);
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
      <DiagramFigure source={source} svg={graphic?.source === source ? graphic.svg : undefined} />
    </div>
  );
}
