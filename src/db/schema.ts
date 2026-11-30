import { sql } from "drizzle-orm";
import {
  boolean,
  pgEnum,
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  date,
  jsonb,
  varchar,
  uniqueIndex,
  index,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

import type { PaperSection } from "@/lib/papers";
import type { ProposalState, Rfp } from "../lib/rfps/types";
import type { ProductInstall, ProductLink, ProductPaperRef } from "@/lib/products";

export const categoryEnum = pgEnum("category", [
  "AI",
  "DT",
  "HW",
  "DS",
  "UP",
]);

export const statusEnum = pgEnum("status", [
  "Research",
  "Writings",
  "Products",
  "Programs",
]);

export const kindEnum = pgEnum("kind", ["Original", "Survey", "implementation"]);

export const productStatusEnum = pgEnum("product_status", [
  "Alpha",
  "Beta",
  "Stable",
  "In development",
]);

export const programStatusEnum = pgEnum("program_status", [
  "Open",
  "Upcoming",
  "Rolling",
  "Closed",
]);

export const papers = pgTable(
  "papers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    number: integer("number").notNull(),
    category: categoryEnum("category").notNull(),
    kind: kindEnum("kind").notNull().default("Original"),
    slug: varchar("slug", { length: 200 }).notNull(),
    title: text("title").notNull(),
    abstract: text("abstract").notNull(),
    status: statusEnum("status").notNull().default("Research"),
    author: text("author").notNull(),
    authorHandle: text("author_handle").notNull(),
    posted: timestamp("posted", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
    updated: timestamp("updated", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
    readingMinutes: integer("reading_minutes").notNull().default(3),
    body: jsonb("body").$type<PaperSection[]>().notNull(),
    hidden: boolean("hidden").notNull().default(false),
    featured: boolean("featured").notNull().default(false),
    source: text("source"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (t) => ({
    bySlug: uniqueIndex("papers_category_slug_uniq").on(t.category, t.slug),
    byNumber: uniqueIndex("papers_category_number_uniq").on(
      t.category,
      t.number
    ),
    byUpdated: index("papers_updated_idx").on(t.updated),
  })
);

export const admins = pgTable(
  "admins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (t) => ({
    emailUniq: uniqueIndex("admins_email_uniq").on(t.email),
  })
);

export const rfps = pgTable(
  "rfps",
  {
    slug: text("slug").primaryKey(),
    project: text("project").notNull(),
    filename: text("filename").notNull(),
    publicSlug: text("public_slug").notNull(),
    history: jsonb("history").$type<Rfp["history"]>().notNull().default(sql`'[]'::jsonb`),
    decisionDate: date("decision_date", { mode: "string" }),
    markdown: text("markdown").notNull(),
    listed: boolean("listed").notNull().default(false),
    revision: integer("revision").notNull().default(1),
  },
  (t) => ({
    byPublicSlug: uniqueIndex("rfps_public_slug_uniq").on(t.publicSlug),
    byNumber: uniqueIndex("rfps_project_number_uniq").on(t.project, sql`left(${t.filename}, 4)`),
    validProject: check("rfps_project_check", sql`${t.project} in ('thinkgraph', 'inference')`),
    validFilename: check("rfps_filename_check", sql`${t.filename} ~ '^[0-9]{4}-[a-z0-9]+(-[a-z0-9]+)*[.]md$'`),
    canonicalSlug: check("rfps_slug_check", sql`${t.slug} = ${t.project} || '-' || left(${t.filename}, -3)`),
    positiveRevision: check("rfps_revision_check", sql`${t.revision} > 0`),
  })
);

export const rfpProposals = pgTable("rfp_proposals", {
  id: uuid("id").primaryKey().defaultRandom(),
  rfpSlug: text("rfp_slug").notNull().references(() => rfps.slug, { onDelete: "cascade" }),
  title: text("title").notNull(),
  author: text("author").notNull(),
  availability: text("availability").notNull(),
  scope: text("scope").notNull(),
  approach: text("approach").notNull(),
  milestones: text("milestones").notNull(),
  verification: text("verification").notNull(),
  state: text("state").$type<ProposalState>().notNull().default("New"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  byRfp: index("rfp_proposals_rfp_created_idx").on(t.rfpSlug, t.createdAt),
  validState: check("rfp_proposals_state_check", sql`${t.state} in ('New', 'In review', 'Accepted', 'Declined')`),
}));

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paperId: uuid("paper_id").references(() => papers.id, { onDelete: "cascade" }),
    rfpSlug: text("rfp_slug").references(() => rfps.slug, { onDelete: "restrict" }),
    anchor: text("anchor"),
    parentId: uuid("parent_id").references((): AnyPgColumn => comments.id, {
      onDelete: "cascade",
    }),
    author: text("author").notNull(),
    handle: text("handle").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (t) => ({
    byPaper: index("comments_paper_idx").on(t.paperId),
    byParent: index("comments_parent_idx").on(t.parentId),
    byRfp: index("comments_rfp_idx").on(t.rfpSlug).where(sql`${t.rfpSlug} is not null`),
    rfpAnchor: check("comments_anchor_requires_rfp", sql`${t.anchor} is null or ${t.rfpSlug} is not null`),
    subject: check("comments_one_subject", sql`num_nonnulls(${t.paperId}, ${t.rfpSlug}) = 1`),
  })
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 80 }).notNull(),
    name: text("name").notNull(),
    tagline: text("tagline").notNull(),
    version: varchar("version", { length: 40 }),
    status: productStatusEnum("status").notNull().default("Alpha"),
    license: text("license").notNull(),
    website: text("website"),
    category: categoryEnum("category").notNull(),
    description: text("description").notNull(),
    highlights: jsonb("highlights").$type<string[]>().notNull(),
    install: jsonb("install").$type<ProductInstall | null>(),
    paperRef: jsonb("paper_ref").$type<ProductPaperRef | null>(),
    links: jsonb("links").$type<ProductLink[]>().notNull(),
    listed: boolean("listed").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    updated: timestamp("updated", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (t) => ({
    slugUniq: uniqueIndex("products_slug_uniq").on(t.slug),
    bySort: index("products_sort_idx").on(t.sortOrder),
  })
);

export type PaperRow = typeof papers.$inferSelect;
export type PaperInsert = typeof papers.$inferInsert;
export type CommentRow = typeof comments.$inferSelect;
export type CommentInsert = typeof comments.$inferInsert;
export type AdminRow = typeof admins.$inferSelect;
export type AdminInsert = typeof admins.$inferInsert;
export const programs = pgTable(
  "programs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 80 }).notNull(),
    name: text("name").notNull(),
    tagline: text("tagline").notNull(),
    status: programStatusEnum("status").notNull().default("Upcoming"),
    startsOn: date("starts_on", { mode: "string" }),
    endsOn: date("ends_on", { mode: "string" }),
    tentativeStart: varchar("tentative_start", { length: 80 }),
    website: text("website"),
    category: categoryEnum("category").notNull(),
    sectors: jsonb("sectors").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    description: text("description").notNull(),
    highlights: jsonb("highlights").$type<string[]>().notNull(),
    listed: boolean("listed").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    updated: timestamp("updated", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (t) => ({
    slugUniq: uniqueIndex("programs_slug_uniq").on(t.slug),
    bySort: index("programs_sort_idx").on(t.sortOrder),
  })
);

export const news = pgTable(
  "news",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 80 }).notNull(),
    title: text("title").notNull(),
    href: text("href"),
    listed: boolean("listed").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    updated: timestamp("updated", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (t) => ({
    slugUniq: uniqueIndex("news_slug_uniq").on(t.slug),
    bySort: index("news_sort_idx").on(t.sortOrder),
  })
);

export type ProductRow = typeof products.$inferSelect;
export type ProductInsert = typeof products.$inferInsert;
export type ProgramRow = typeof programs.$inferSelect;
export type ProgramInsert = typeof programs.$inferInsert;
export type NewsRow = typeof news.$inferSelect;
export type NewsInsert = typeof news.$inferInsert;
