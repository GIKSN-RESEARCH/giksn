import type { MetadataRoute } from "next";
import { listPapersPublic, listProgramsPublic } from "@/db/queries";
import { getRfps } from "@/lib/rfps";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = "https://www.giksn.com";
  const [papers, programs] = await Promise.all([listPapersPublic(), listProgramsPublic()]);
  return [
    ...["", "/about", "/archive", "/ai", "/dt", "/hw", "/ds", "/updates", "/products", "/programs", "/submit", "/terms", "/privacy", "/rfps"].map((path) => ({ url: base + path })),
    ...papers.map((p) => ({ url: `${base}/${p.category.toLowerCase()}/${p.slug}`, lastModified: p.updated })),
    ...programs.map((p) => ({ url: `${base}/programs/${p.slug}` })),
    ...getRfps().map((r) => ({ url: `${base}/rfps/${r.slug}`, lastModified: r.updated ?? undefined })),
  ];
}
