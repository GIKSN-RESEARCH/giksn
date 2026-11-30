import { rfpStatusLabel, type RfpStatus } from "@/lib/rfps/types";

const styles: Record<RfpStatus, string> = {
  Draft: "border-rule text-ink-soft",
  "Final comment period": "border-ink bg-ink text-paper",
  Accepted: "border-ink bg-tint text-ink",
  Rejected: "border-dashed border-ink-soft text-ink-soft",
};

export function RfpStatusBadge({ status, starter = false }: { status: RfpStatus; starter?: boolean }) {
  return (
    <span className={`inline-flex border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] ${styles[status]}`}>
      {rfpStatusLabel(status, starter)}
    </span>
  );
}
