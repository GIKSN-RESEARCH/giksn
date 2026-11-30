import { rfpStatusLabel, type RfpStatus } from "@/lib/rfps/types";

const styles: Record<RfpStatus, string> = {
  Draft: "border-ink-faint text-ink-soft",
  "Open for proposals": "border-accent-deep bg-accent-deep text-white",
  "Final comment": "border-accent-deep text-accent-deep",
  Accepted: "border-ink bg-ink text-white",
  Closed: "border-dashed border-ink-faint text-ink-soft",
};

export function RfpStatusBadge({ status, starter = false }: { status: RfpStatus; starter?: boolean }) {
  return (
    <span className={`inline-flex whitespace-nowrap border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] ${styles[status]}`}>
      {rfpStatusLabel(status, starter)}
    </span>
  );
}
