"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export type EditorialSelectOption<T extends string> = {
  value: T;
  label: string;
  hint?: string;
};

type Props<T extends string> = {
  value: T;
  options: readonly EditorialSelectOption<T>[];
  onChange: (next: T) => void;
  disabled?: boolean;
  width?: "auto" | "full";
  ariaLabel?: string;
};

export function EditorialSelect<T extends string>({
  value,
  options,
  onChange,
  disabled,
  width = "full",
  ariaLabel,
}: Props<T>) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const open = activeIndex !== null;
  const listId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));

  useEffect(() => {
    if (!open) return;
    function onDoc(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setActiveIndex(null);
      }
    }
    document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [open]);

  function choose(index: number) {
    setActiveIndex(null);
    const next = options[index].value;
    if (next !== value) onChange(next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    let next: number;
    switch (event.key) {
      case "ArrowDown":
        next = activeIndex === null ? selectedIndex : Math.min(activeIndex + 1, options.length - 1);
        break;
      case "ArrowUp":
        next = activeIndex === null ? selectedIndex : Math.max(activeIndex - 1, 0);
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = options.length - 1;
        break;
      case "Enter":
      case " ":
        if (activeIndex === null) return; // Opening uses the button's native click.
        event.preventDefault();
        choose(activeIndex);
        return;
      case "Escape":
        if (open) {
          event.preventDefault();
          setActiveIndex(null);
        }
        return;
      default:
        return;
    }
    event.preventDefault();
    setActiveIndex(next);
    document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div
      ref={ref}
      className={`relative inline-block ${width === "full" ? "w-full" : ""}`}
    >
      <button
        type="button"
        role="combobox"
        disabled={disabled || !options.length}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setActiveIndex(open ? null : selectedIndex);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => setActiveIndex(null)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${activeIndex}` : undefined}
        aria-label={ariaLabel}
        className={`group flex min-h-11 cursor-pointer items-center justify-between gap-3 ${
          width === "full" ? "w-full" : "min-w-[180px]"
        } bg-paper border border-rule px-4 py-3 text-[12px] uppercase tracking-[0.14em] text-ink hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-deep transition-colors disabled:opacity-50 ${
          open ? "border-accent" : ""
        }`}
      >
        <span className="text-left font-mono">{options[selectedIndex]?.label}</span>
        <svg
          aria-hidden
          viewBox="0 0 10 6"
          className={`h-[6px] w-[10px] shrink-0 text-ink-faint group-hover:text-accent transition-transform ${
            open ? "rotate-180" : ""
          }`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="square"
        >
          <path d="M1 1l4 4 4-4" />
        </svg>
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          onMouseDown={(event) => event.preventDefault()}
          className="absolute left-0 right-0 z-30 mt-1 bg-paper border border-rule shadow-[0_8px_24px_-12px_rgba(40,30,50,0.18)]"
        >
          {options.map((opt, i) => {
            const selected = opt.value === value;
            return (
              <li
                key={opt.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={selected}
                onClick={() => choose(i)}
                className={`flex min-h-11 cursor-pointer items-center gap-3 border-b border-rule-soft px-4 py-3 text-left last:border-b-0 hover:bg-tint ${
                  i === activeIndex ? "bg-accent-wash text-accent-deep" : "text-ink"
                }`}
              >
                <span className="flex-1 min-w-0">
                  <span className="block font-mono text-[12px] uppercase tracking-[0.14em]">
                    {opt.label}
                  </span>
                  {opt.hint && (
                    <span className="block mt-1 font-display italic text-[12px] text-ink-soft leading-[1.45] normal-case tracking-normal">
                      {opt.hint}
                    </span>
                  )}
                </span>
                {selected && (
                  <span aria-hidden className="font-mono text-[10px] text-accent shrink-0">
                    ✓
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
