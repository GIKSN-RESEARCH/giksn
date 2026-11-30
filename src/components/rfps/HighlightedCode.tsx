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

export function HighlightedCode({ code, lang }: { code: string; lang?: string }) {
  const highlighted = lang && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : null;
  return (
    <div className="code-block">
      <div className="code-block-lang flex items-center justify-between gap-3">
        <span>{lang || "Code"}</span>
        <CopyButton text={code} />
      </div>
      <pre>
        {highlighted
          ? <code dangerouslySetInnerHTML={{ __html: highlighted }} />
          : <code>{code}</code>}
      </pre>
    </div>
  );
}
