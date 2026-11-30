export function FilterRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-rule-soft px-4 py-3 flex items-center gap-3 flex-wrap">
      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft w-16 sm:w-20 flex-shrink-0">
        {label}
      </span>
      <div className="flex items-center gap-1.5 flex-wrap">{children}</div>
    </div>
  );
}

export function filterChipClass(active: boolean) {
  return [
    "px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.12em] border transition-colors",
    active
      ? "bg-accent-deep !text-white border-accent-deep"
      : "border-rule text-ink-soft hover:border-accent hover:text-accent-deep",
  ].join(" ");
}
