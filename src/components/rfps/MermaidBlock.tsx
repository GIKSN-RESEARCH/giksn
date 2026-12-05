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
    flowchart: { useMaxWidth: false, inheritDir: true },
  });
  return mermaid;
}

let library: ReturnType<typeof loadMermaid> | undefined;
let nextDiagramId = 1;
const minimumScale = 13 / 16;

async function renderDiagram(mermaid: Awaited<ReturnType<typeof loadMermaid>>, source: string) {
  const { svg } = await mermaid.render(`rfp-diagram-${nextDiagramId++}`, source);
  const image = new DOMParser().parseFromString(svg, "text/html").querySelector("svg");
  if (!image) throw new Error("Missing diagram SVG");
  const { width, height } = image.viewBox.baseVal;
  if (width > 0 && height > 0) {
    image.setAttribute("width", String(width));
    image.setAttribute("height", String(height));
    image.style.removeProperty("max-width");
    // Keep labels readable when a wide diagram needs horizontal scrolling.
    image.style.minWidth = `${width * minimumScale}px`;
  }
  return { svg: image.outerHTML, width };
}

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
        const chart = source.replace(/^%%\s*caption:.*\n/i, "");
        let diagram = await renderDiagram(mermaid, chart);
        if (cancelled || !container.current) return;
        // Try a vertical layout for long pipelines. The source toggle always
        // shows the author's original direction and caption.
        const available = container.current.clientWidth - 34; // Figure padding and border.
        if (diagram.width * minimumScale > available && /^flowchart LR\b/.test(chart)) {
          const vertical = await renderDiagram(mermaid, chart.replace(/^flowchart LR\b/, "flowchart TB"))
            .catch(() => null);
          if (vertical && vertical.width < diagram.width) diagram = vertical;
        }
        if (!cancelled) setGraphic({ source, svg: diagram.svg });
      } catch (error) {
        if (!cancelled) console.warn("Could not draw the RFP diagram. Showing its source.", error);
      }
    }
    // Render below-the-fold figures during hydration so they are ready before
    // readers scroll to them, print the page or capture the full document.
    void draw();
    return () => {
      cancelled = true;
    };
  }, [source]);

  return <div ref={container}>
    <DiagramFigure source={source} number={number} svg={graphic?.source === source ? graphic.svg : undefined} />
  </div>;
}
