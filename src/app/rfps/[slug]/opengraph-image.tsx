import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { getRfp } from "@/lib/rfps";
import { rfpStatusLabel } from "@/lib/rfps/types";

export const alt = "GIKSN Research RFP";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const rfp = await getRfp((await params).slug);
  if (!rfp) notFound();
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 64, background: "#fff", color: "#281e32", borderTop: "8px solid #35a29f", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", fontSize: 30 }}>GIKSN Research · Requests for Proposals</div>
      <div style={{ display: "flex", marginTop: 58, fontSize: 28, color: "#237775" }}>{rfp.id} · {rfp.projectLabel}</div>
      <div style={{ display: "flex", fontSize: rfp.title.length > 64 ? 52 : 72, lineHeight: 1.08, marginTop: 20 }}>{rfp.title}</div>
      <div style={{ display: "flex", fontSize: 27, marginTop: "auto", borderTop: "1px solid #ddd", paddingTop: 20 }}>{rfpStatusLabel(rfp.status, rfp.starter)}</div>
    </div>, size
  );
}
