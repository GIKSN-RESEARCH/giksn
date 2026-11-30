import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import ini from "highlight.js/lib/languages/ini";
import json from "highlight.js/lib/languages/json";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import yaml from "highlight.js/lib/languages/yaml";
import { CopyButton } from "./CopyButton";

for (const [name, grammar] of Object.entries({ bash, ini, json, rust, sql, typescript, yaml })) {
  hljs.registerLanguage(name, grammar);
}
hljs.registerAliases("shell", { languageName: "bash" });

export function HighlightedCode({ code, lang, filename }: { code: string; lang?: string; filename?: string }) {
  const highlighted = lang && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : null;
  return (
    <figure className="code-block">
      <figcaption className="code-block-lang flex items-center justify-between gap-3">
        <span>{lang || "Code"}{filename && <> · {filename}</>}</span>
        <CopyButton text={code} />
      </figcaption>
      <pre>
        {highlighted
          ? <code dangerouslySetInnerHTML={{ __html: highlighted }} />
          : <code>{code}</code>}
      </pre>
    </figure>
  );
}
