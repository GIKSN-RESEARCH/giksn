import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { CategoryNav } from "@/components/CategoryNav";
import { Conversation } from "@/components/Conversation";
import { Footer } from "@/components/Footer";
import { Masthead } from "@/components/Masthead";
import { RfpBody } from "@/components/rfps/RfpBody";
import { RfpStatusBadge } from "@/components/rfps/RfpStatusBadge";
import { getRfpAnchorCounts, getRfpDiscussion } from "@/db/queries";
import { countComments, formatDate } from "@/lib/papers";
import { getRfp, getRfpRelations, getRfps } from "@/lib/rfps";
import type { Rfp } from "@/lib/rfps/types";
import { readRfpBody, proposalReplyAnchors } from "@/lib/rfps/body";
import { rfpAuthor } from "@/lib/rfps/author";
import { RfpToc } from "@/components/rfps/RfpToc";
import { RfpNotice } from "@/components/rfps/RfpNotice";
import { RfpRail } from "@/components/rfps/RfpRail";
import { HowToRespond, Proposals } from "@/components/rfps/RfpProposals";
import { postRfpReply } from "./actions";

// Public reads must honor the current revision and visibility after an editor saves.
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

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

function Neighbours({ previous, next }: { previous?: Rfp; next?: Rfp }) {
  if (!previous && !next) return null;
  return <nav aria-label="Adjacent RFPs" className="mt-10 grid border border-rule sm:grid-cols-2">
    <div className="min-w-0 border-b border-rule sm:border-r sm:border-b-0">
      {previous && <Link className="block min-h-11 p-4 hover:bg-tint" href={"/rfps/" + previous.slug}>
        <span className="kicker block !text-ink-soft">← Previous · {previous.id}</span>
        <span className="mt-2 block font-display text-lg wrap-anywhere">{previous.title}</span>
      </Link>}
    </div>
    <div className="min-w-0 sm:text-right">{next && <Link className="block min-h-11 p-4 hover:bg-tint" href={"/rfps/" + next.slug}>
      <span className="kicker block !text-ink-soft">Next · {next.id} →</span>
      <span className="mt-2 block font-display text-lg wrap-anywhere">{next.title}</span>
    </Link>}</div>
  </nav>;
}

export default async function RfpPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const rfp = await getRfp(slug);
  if (!rfp) notFound();
  const path = "/rfps/" + rfp.slug;
  if (slug !== rfp.slug) {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(await searchParams)) {
      if (typeof value === "string") query.append(name, value);
      else value?.forEach(item => query.append(name, item));
    }
    permanentRedirect(query.size ? path + "?" + query : path);
  }
  const [all, comments, counts, author] = await Promise.all([
    getRfps(), getRfpDiscussion(rfp.storageSlug), getRfpAnchorCounts(rfp.storageSlug), rfpAuthor(rfp.author),
  ]);
  const { dependencies, dependents, previous, next } = getRfpRelations(rfp, all);
  const parsed = readRfpBody(rfp.body, rfp.status === "Draft" || rfp.status === "Open for proposals");
  const build = parsed.headings.find(h => h.label.toLowerCase() === "what we need built");
  const respond = parsed.headings.find(h => h.id === "respond");
  const replies = countComments(comments);
  const showProposals = rfp.proposalCount > 0 || (rfp.status !== "Accepted" && rfp.status !== "Closed");
  const metadata = <RfpRail author={author} rfp={rfp} dependencies={dependencies} dependents={dependents} replies={replies} />;
  const jsonLd = {
    "@context": "https://schema.org", "@type": "TechArticle",
    headline: rfp.title, description: rfp.summary, identifier: rfp.id,
    url: "https://www.giksn.com" + path, dateCreated: rfp.created ?? undefined, dateModified: rfp.updated ?? undefined,
    author: author ? { "@type": "Person", name: author.name ?? author.handle } : undefined,
    isPartOf: { "@type": "CollectionPage", name: "GIKSN Research RFPs", url: "https://www.giksn.com/rfps" },
  };
  return <>
    <Masthead /><CategoryNav active="RFPS" />
    <main className="mx-auto w-full max-w-360 px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft">
        <Link href="/rfps" className="inline-flex min-h-11 items-center link-underline">RFPs</Link><span aria-hidden>/</span>
        <Link href={"/rfps?project=" + rfp.project} className="inline-flex min-h-11 items-center link-underline">{rfp.projectLabel}</Link><span aria-hidden>/</span>
        <span aria-current="page" className="text-ink">{rfp.id}</span>
      </nav>
      <article>
        <header>
          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft">
            <span className="text-accent-deep">{rfp.id}</span><RfpStatusBadge status={rfp.status} starter={rfp.starter} />
            <span className="text-ink"><span aria-hidden="true">● </span>{rfp.projectLabel}</span>
            {rfp.area && <span>{rfp.area}</span>}<span>{rfp.readMinutes} min read</span>
          </div>
          <h1 className="headline max-w-[32ch] text-[clamp(2rem,5.2vw,3.75rem)] wrap-anywhere">{rfp.title}</h1>
          <p className="mt-5 max-w-[780px] font-display text-base leading-[1.55] text-ink-soft italic wrap-anywhere sm:text-xl">{rfp.summary}</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft empty:hidden">
            {author && <span>By <span className="font-body text-sm tracking-normal text-ink normal-case">{author.name ?? "@" + author.handle}</span>
              {author.name && <span className="ml-2 normal-case">{author.x
                ? <a href={"https://x.com/" + author.x} className="link-underline">@{author.handle}</a>
                : "@" + author.handle}</span>}</span>}
            {rfp.created && <span>Created <time dateTime={rfp.created}>{formatDate(rfp.created)}</time></span>}
            {rfp.updated && <span>Updated <time dateTime={rfp.updated}>{formatDate(rfp.updated)}</time></span>}
          </div>
          <RfpNotice rfp={rfp} buildAnchor={build?.id} />
        </header>
        <div className="mt-8 grid min-w-0 gap-6 lg:mt-14 lg:grid-cols-[minmax(210px,300px)_minmax(0,860px)] lg:gap-x-[clamp(32px,5vw,72px)]">
          <aside aria-label="RFP sidebar" className="min-w-0 lg:sticky lg:top-16 lg:max-h-[calc(100dvh-5rem)] lg:self-start lg:overflow-y-auto">
            <RfpToc headings={parsed.headings} proposalCount={rfp.proposalCount} replies={replies} showProposals={showProposals} />
            <div className="mt-10 hidden lg:block">{metadata}</div>
          </aside>
          <div className="min-w-0">
            <RfpBody body={rfp.body} parsed={parsed} counts={counts} resources={all} dependsOn={rfp.dependsOn} unblocks={rfp.unblocks} />
            {respond && <HowToRespond rfp={rfp} heading={respond} count={counts.respond} />}
            <div className="mt-10 border-t border-rule pt-6 lg:hidden">{metadata}</div>
            <Proposals rfp={rfp} counts={counts} />
            <Neighbours previous={previous} next={next} />
            <Conversation comments={comments} endpoint={postRfpReply.bind(null, rfp.slug)} anchors={[...parsed.anchors, ...proposalReplyAnchors(rfp.proposals)]} />
          </div>
        </div>
      </article>
    </main>
    <Footer />
  </>;
}
