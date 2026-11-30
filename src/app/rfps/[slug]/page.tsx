import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CategoryNav } from "@/components/CategoryNav";
import { Conversation } from "@/components/Conversation";
import { Footer } from "@/components/Footer";
import { Masthead } from "@/components/Masthead";
import { RfpBody } from "@/components/rfps/RfpBody";
import { RfpStatusBadge } from "@/components/rfps/RfpStatusBadge";
import { getRfpDiscussion } from "@/db/queries";
import { formatDate } from "@/lib/papers";
import { getRfp, getRfpRelations, getRfps } from "@/lib/rfps";
import { rfpStatusLabel, type Rfp } from "@/lib/rfps/types";

export const revalidate = 3600;
type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return (await getRfps()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const rfp = await getRfp((await params).slug);
  if (!rfp) notFound();
  const title = `${rfp.id}: ${rfp.title} · GIKSN Research RFPs`;
  const path = `/rfps/${rfp.slug}`;
  const image = `${path}/opengraph-image`;
  return {
    title, description: rfp.summary,
    alternates: { canonical: path },
    openGraph: { type: "article", title, description: rfp.summary, url: path, images: [{ url: image, width: 1200, height: 630, alt: `${rfp.id}: ${rfp.title}` }] },
    twitter: { card: "summary_large_image", title, description: rfp.summary, images: [image] },
  };
}

function notice(rfp: Rfp) {
  switch (rfp.status) {
    case "Draft": return "This RFP is a draft. Nothing in it is built yet. Comments shape it.";
    case "Final comment period": return "This RFP is in its final comment period. Comment now if you want to influence the decision.";
    case "Accepted": return `This RFP was accepted.${rfp.decision ? ` Decision: ${rfp.decision}` : ""}`;
    case "Rejected": return `This RFP was rejected and is kept on record.${rfp.decision ? ` Decision: ${rfp.decision}` : ""}`;
  }
}

function Meta({ term, children }: { term: string; children: ReactNode }) {
  return <div className="flex justify-between gap-3 border-b border-rule-soft pb-2.5">
    <dt className="text-ink-soft uppercase tracking-[0.12em]">{term}</dt>
    <dd className="text-ink text-right min-w-0 wrap-anywhere">{children}</dd>
  </div>;
}

function DesignLink({ rfp }: { rfp: Rfp }) {
  return <Link href={`/rfps/${rfp.slug}`} className="block link-underline wrap-anywhere">
    <span className="mr-2 font-mono text-[11px] tracking-[0.14em] text-accent-deep">{rfp.id}</span>{rfp.title}
  </Link>;
}

export default async function RfpPage({ params }: Props) {
  const rfp = await getRfp((await params).slug);
  if (!rfp) notFound();
  const [all, comments] = await Promise.all([getRfps(), getRfpDiscussion(rfp.slug)]);
  const { dependencies, dependents, previous, next } = getRfpRelations(rfp, all);
  const path = `/rfps/${rfp.slug}`;
  const jsonLd = {
    "@context": "https://schema.org", "@type": "TechArticle",
    headline: rfp.title, description: rfp.summary, identifier: rfp.id,
    url: `https://www.giksn.com${path}`,
    dateCreated: rfp.created ?? undefined, dateModified: rfp.updated ?? undefined,
    author: rfp.author ? { "@type": "Person", name: rfp.author } : undefined,
    isPartOf: { "@type": "CollectionPage", name: "GIKSN Research RFPs", url: "https://www.giksn.com/rfps" },
  };
  const metadata = <>
    <div className="kicker mb-3">Metadata</div>
    <dl className="font-mono text-[12px] space-y-2.5">
      <Meta term="Reference">{rfp.id}</Meta>
      <Meta term="Project">{rfp.projectLabel}</Meta>
      <Meta term="Status">{rfpStatusLabel(rfp.status, rfp.starter)}</Meta>
      {rfp.author && <Meta term="Author">@{rfp.author}</Meta>}
      {rfp.created && <Meta term="Created">{formatDate(rfp.created)}</Meta>}
      {rfp.updated && <Meta term="Updated">{formatDate(rfp.updated)}</Meta>}
      <Meta term="Discussion"><a href="#conversation" className="link-underline">The conversation</a></Meta>
      {rfp.decision && <Meta term="Decision">{rfp.decision}</Meta>}
      {dependencies.length > 0 && <Meta term="Depends on">{dependencies.map((d) =>
        <Link key={d.id} href={`/rfps/${d.slug}`} className="ml-2 inline-block link-underline">{d.id}</Link>)}</Meta>}
    </dl>
    <div className="mt-8 divider-dashed" />
    <div className="kicker mt-8 mb-3">Cite this RFP</div>
    <code className="block bg-tint p-3 text-[12px] leading-relaxed break-all">www.giksn.com{path}</code>
  </>;

  return <>
    <Masthead />
    <CategoryNav active="RFPS" />
    <main className="w-full mx-auto max-w-360 px-4 sm:px-6 lg:px-10 pt-8 sm:pt-10 pb-12 sm:pb-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft mb-6 sm:mb-8 flex items-center gap-2 flex-wrap">
        <Link href="/rfps" className="link-underline">RFPs</Link><span aria-hidden>/</span>
        <Link href={`/rfps?project=${rfp.project}`} className="link-underline">{rfp.projectLabel}</Link><span aria-hidden>/</span>
        <span aria-current="page">{rfp.id}</span>
      </nav>
      <article className="grid grid-cols-12 gap-6 md:gap-10">
        <header className="col-span-12 min-w-0 pb-8 sm:pb-10 border-b border-rule">
          <div className="flex items-center gap-3 sm:gap-4 mb-4 sm:mb-5 flex-wrap font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft">
            <span className="text-[12px] text-accent-deep">{rfp.id}</span>
            <RfpStatusBadge status={rfp.status} starter={rfp.starter} />
            <span>{rfp.projectLabel}</span><span>{rfp.readMinutes} min read</span>
          </div>
          <h1 className="headline max-w-[24ch] wrap-anywhere text-[clamp(1.85rem,5.6vw,4.4rem)]">{rfp.title}</h1>
          <p className="mt-5 sm:mt-7 max-w-[60ch] text-[16px] sm:text-[19px] leading-[1.55] text-ink-soft font-display italic wrap-anywhere">{rfp.summary}</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft empty:hidden">
            {rfp.author && <span>By <span className="text-ink normal-case tracking-normal">@{rfp.author}</span></span>}
            {rfp.created && <span>Created <time dateTime={rfp.created}>{formatDate(rfp.created)}</time></span>}
            {rfp.updated && <span>Updated <time dateTime={rfp.updated}>{formatDate(rfp.updated)}</time></span>}
          </div>
          <p className="mt-6 border-l-2 border-accent pl-4 text-[14px] text-ink-soft max-w-[74ch]">{notice(rfp)}</p>
        </header>
        <RfpBody body={rfp.body} metadata={metadata} />
      </article>
      {(previous || next) && <nav aria-label="RFPs in this project" className="mt-10 pt-6 border-t border-rule flex flex-wrap justify-between gap-6">
        {previous && <div><div className="kicker mb-2">Previous RFP</div><DesignLink rfp={previous} /></div>}
        {next && <div className="sm:ml-auto sm:text-right"><div className="kicker mb-2">Next RFP</div><DesignLink rfp={next} /></div>}
      </nav>}
      {(dependencies.length + dependents.length > 0) && <section className="mt-8 border-t border-rule pt-6">
        <h2 className="kicker mb-3">Related RFPs</h2>
        <ul className="grid gap-3 sm:grid-cols-2">{[...dependencies, ...dependents].map((related) =>
          <li key={related.id} className="border border-rule p-4"><DesignLink rfp={related} /></li>
        )}</ul>
      </section>}
      <Conversation comments={comments} endpoint={`/api/rfps/${rfp.slug}/comments`} note="Comment here to discuss this design. The decision is recorded on this page." />
    </main>
    <Footer />
  </>;
}
