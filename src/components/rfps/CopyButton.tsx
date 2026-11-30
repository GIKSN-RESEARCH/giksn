"use client";

import { useState } from "react";

export function CopyButton({ text, heading }: { text?: string; heading?: { id: string; label: string } }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      const url = new URL(window.location.href);
      if (heading) url.hash = heading.id;
      await navigator.clipboard.writeText(heading ? url.href : text ?? "");
      setMessage("Copied");
    } catch {
      setMessage("Copy unavailable");
    }
  }

  return (
    <button
      type="button"
      aria-label={message || (heading ? `Copy link to ${heading.label}` : "Copy code")}
      title={heading ? "Copy link to section" : "Copy code"}
      onBlur={() => setMessage("")}
      onClick={copy}
      className={heading
        ? "ml-1 min-h-11 min-w-11 align-middle px-1 font-mono text-xs font-normal text-ink-soft lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
        : "min-h-11 min-w-11 text-ink-soft underline underline-offset-2 hover:text-ink"}
    >
      <span aria-live="polite">{message || (heading ? "#" : "Copy")}</span>
    </button>
  );
}
