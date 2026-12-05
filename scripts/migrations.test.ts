import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import test from "node:test";
import { eq, sql, TransactionRollbackError } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import journal from "../drizzle/meta/_journal.json";
import { admins, comments, news, papers, products, programs, rfpProposals, rfps } from "../src/db/schema";
import { kindSchema, productStatusSchema } from "../src/lib/validators";
import { kindLabel } from "../src/lib/papers";
import { rfpAuthor } from "../src/lib/rfps/author";
import { filterRfps } from "../src/lib/rfps/listing";
import { addComment, getPaperBySlug, getRfpAnchorCounts, getRfpDiscussion, getRfpReplyCounts, InvalidReplyError } from "../src/db/queries";

import { createRfp, getRfp, getRfps, listAdminRfps, listOffersForReview, reviewOffer, submitOffer, updateRfp } from "../src/db/rfps";

const execFileAsync = promisify(execFile);

test("migrations and the Rust stack seed preserve existing content on rerun", async (t) => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url, "Set TEST_DATABASE_URL to an empty, disposable PostgreSQL database.");

  const originalUrl = process.env.DATABASE_URL;
  const client = postgres(url, { max: 1, prepare: false });
  const db = drizzle(client);

  try {
    const tables = await client`
      select table_name from information_schema.tables
      where table_schema in ('public', 'drizzle')
    `;
    assert.equal(tables.length, 0, "Refusing to run against an initialized database.");
    // Application services open their shared connection lazily on the first query.
    process.env.DATABASE_URL = url;
    await assert.rejects(client`select * from papers`, { code: "42P01" });

    const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" });
    const migrate = () => execFileAsync("npm", ["run", "db:migrate"], {
      env: { ...process.env, DATABASE_URL: url },
      timeout: 30_000,
    });
    await t.test("the catalogue upgrade preserves edited and private RFPs and occupied URLs", async () => {
      const index = journal.entries.findIndex(entry => entry.tag === "0018_complete_rfp_catalogue");
      assert.ok(index > 0, "The release migration must be present in the Drizzle journal.");
      // Leave an empty database for the normal deployment command after exercising this upgrade.
      await assert.rejects(db.transaction(async tx => {
        for (const migration of migrations.slice(0, index)) {
          for (const statement of migration.sql) await tx.execute(sql.raw(statement));
        }
        const [runtime, custom, occupant] = await tx.insert(rfps).values([
          { slug: "thinkgraph-0006-graph-runtime", project: "thinkgraph", filename: "0006-graph-runtime.md",
            publicSlug: "graph-runtime", listed: false, revision: 7,
            markdown: "# RFP 0006: Editor's title\n\n- Author: @preview-editor\n\n## Summary\n\nA note about @preview-editor.",
            history: [{date: "2026-11-29", message: "Editorial review"}] },
          { slug: "thinkgraph-0015-custom", project: "thinkgraph", filename: "0015-custom.md",
            publicSlug: "custom", listed: false, revision: 4, markdown: "# RFP 0015: My private design" },
          { slug: "inference-9999-retrieval", project: "inference", filename: "9999-retrieval.md",
            publicSlug: "retrieval", listed: true, markdown: "# RFP 9999: An editor's retrieval proposal" },
        ]).returning();
        const [reply] = await tx.insert(comments).values({
          rfpSlug: runtime.slug, author: "Contributor", handle: "reader", body: "A reply to preserve.",
        }).returning();
        const applyContent = async () => {
          for (const statement of migrations[index].sql) await tx.execute(sql.raw(statement));
        };
        await applyContent();
        const readRows = () => tx.select().from(rfps).orderBy(rfps.slug);
        const first = await readRows();
        await applyContent();
        assert.deepEqual(await readRows(), first, "Replaying the SQL must not overwrite editorial changes.");
        const rows = new Map(first.map(row => [row.slug, row]));
        assert.deepEqual(rows.get(custom.slug), custom);
        assert.deepEqual(rows.get(occupant.slug), occupant);
        assert.deepEqual(rows.get(runtime.slug), { ...runtime, revision: 8,
          markdown: runtime.markdown.replace("- Author: @preview-editor", "- Author: @siddharthmanjul") });
        assert.equal(rows.get("thinkgraph-0005-retrieval")?.publicSlug, "thinkgraph-retrieval");
        for (const number of ["0007", "0008", "0009", "0016"]) {
          assert.equal(first.find(row => row.project === "thinkgraph" && row.filename.startsWith(number))?.listed, false,
            "Public RFPs cannot depend on a private entry.");
        }
        assert.deepEqual(await tx.select().from(comments), [reply]);
        tx.rollback();
      }), TransactionRollbackError);
    });
    await t.test("renumbering keeps reader contributions with their topics and preserves later edits", async () => {
      const index = journal.entries.findIndex(entry => entry.tag === "0019_rfp_working_order");
      assert.ok(index > 0);
      await assert.rejects(db.transaction(async tx => {
        for (const migration of migrations.slice(0, index)) {
          for (const statement of migration.sql) await tx.execute(sql.raw(statement));
        }
        const [custom] = await tx.insert(rfps).values({
          slug: "thinkgraph-9998-private", project: "thinkgraph", filename: "9998-private.md",
          publicSlug: "private", listed: false, markdown: "# RFP 9998: Private work",
        }).returning();
        const old = "thinkgraph-0002-checkpoints";
        const other = "thinkgraph-0007-checkpointing-and-durable-state";
        const destination = "thinkgraph-0006-checkpointing";
        const history = [{ date: "2026-12-01", message: "Reviewed" }];
        await tx.update(rfps).set({ revision: 5, history }).where(eq(rfps.slug, old));
        const [reply] = await tx.insert(comments).values({
          rfpSlug: old, author: "Reader", handle: "reader", body: "Keep this.", anchor: "summary",
        }).returning();
        const [offer] = await tx.insert(rfpProposals).values({
          rfpSlug: other, title: "Checkpoint storage", author: "Reader", availability: "Weekly",
          scope: "Storage", approach: "Use SQLite", milestones: "First version", verification: "Tests",
        }).returning();
        const applyRelease = async () => {
          for (const statement of migrations[index].sql) await tx.execute(sql.raw(statement));
        };
        await tx.execute(sql`SAVEPOINT occupied_url`);
        await tx.update(rfps).set({ publicSlug: "framework-architecture" }).where(eq(rfps.slug, custom.slug));
        await assert.rejects(applyRelease(), (error: unknown) =>
          error instanceof Error && (error.cause as { code?: string })?.code === "23505");
        await tx.execute(sql`ROLLBACK TO SAVEPOINT occupied_url`);
        await applyRelease();
        assert.deepEqual(await tx.select().from(comments), [{ ...reply, rfpSlug: destination }]);
        assert.deepEqual(await tx.select().from(rfpProposals), [{ ...offer, rfpSlug: destination }]);
        assert.deepEqual(await tx.select().from(rfps).where(eq(rfps.slug, custom.slug)), [custom]);
        const [entry] = await tx.select().from(rfps).where(eq(rfps.slug, destination));
        assert.equal(entry.revision, 6);
        assert.deepEqual(entry.history, history);
        const [edited] = await tx.update(rfps).set({ listed: false, markdown: entry.markdown + "\nEditor update." })
          .where(eq(rfps.slug, destination)).returning();
        await applyRelease();
        assert.deepEqual(await tx.select().from(rfps).where(eq(rfps.slug, destination)), [edited]);
        tx.rollback();
      }), TransactionRollbackError);
    });
    await migrate();

    await t.test("fresh deployment publishes the complete editorial catalogue without reader fixtures", async () => {
      const catalogue = await getRfps();
      const references = Array.from({ length: 20 }, (_, i) => "TG-" + String(i + 1).padStart(4, "0"));
      references.splice(19, 0, "IE-0001");
      const ordered = ["1", "2", "3"].flatMap(page => filterRfps(catalogue, { page }).rows);
      assert.deepEqual(ordered.map(r => r.id), references);
      for (const [i, entry] of ordered.entries()) {
        assert.equal(entry.status, "Open for proposals");
        assert.equal(entry.starter, false);
        assert.equal(entry.opens, "2026-12-07");
        assert.equal(entry.closes, new Date(Date.UTC(2026, 11, 21 + i * 14)).toISOString().slice(0, 10));
        assert.ok(entry.readMinutes > 1 && entry.summary, entry.id);
        assert.doesNotMatch(entry.title + " " + entry.summary, /title pending|design is pending|reference is reserved/i);
        for (const ref of entry.dependsOn) {
          const dependency = ordered.slice(0, i).find(r => r.id === ref);
          assert.ok(dependency?.unblocks.includes(entry.id), entry.id + " must follow " + ref);
        }
      }
      const rows = await listAdminRfps();
      assert.equal(rows.length, 21);
      for (const row of rows) {
        const file = "content/rfps/" + row.project + "/" + row.filename;
        assert.equal(row.markdown, await readFile(file, "utf8"), "Migration must preserve " + file);
      }
      const runtime = await getRfp("graph-runtime");
      assert.equal(runtime?.id, "TG-0005");
      assert.equal(runtime.author, "siddharthmanjul");
      assert.equal((await rfpAuthor(runtime.author))?.name, "Siddharth Manjul");
      assert.equal((await db.select().from(rfpProposals)).length, 0);
      assert.equal((await db.select().from(comments)).length, 0);
      assert.equal((await db.select().from(admins)).length, 0);
    });

    // Selecting through the current ORM schema checks every expected column.
    for (const table of [admins, comments, news, papers, products, programs, rfps]) {
      await db.select().from(table).limit(1);
    }

    const [paper] = await db.insert(papers).values({
      number: 1,
      category: "AI",
      kind: "implementation",
      slug: "thinkgraph-0002-core-types-and-models",
      title: "Migration check",
      abstract: "Preserved across deployment builds.",
      author: "Test",
      authorHandle: "test",
      body: [],
    }).returning();
    const [paperReply] = await db.insert(comments).values({
      paperId: paper.id,
      author: "Test",
      handle: "test",
      body: "Preserve this comment.",
    }).returning();

    const [rinneBefore] = await db.select().from(products).where(eq(products.slug, "rinne"));
    const seed = (...args: string[]) => execFileAsync("node", [
      "--import", "tsx", "scripts/_seed-rust-stack.ts", ...args,
    ], { env: { ...process.env, DATABASE_URL: url }, timeout: 30_000 });
    const dryRun = await seed();
    assert.match(dryRun.stdout, /No database connection opened/);
    assert.equal((await db.select().from(products)).length, 1);

    await seed("--apply");
    await seed("--apply");
    await migrate();

    assert.deepEqual(await db.select().from(papers), [paper]);
    assert.equal((await db.select().from(comments)).length, 1);
    const productRows = await db.select().from(products);
    assert.equal(productRows.length, 3);
    assert.deepEqual(productRows.find((entry) => entry.slug === "rinne"), rinneBefore);
    const rustProducts = productRows.filter((entry) => entry.slug !== "rinne");
    assert.ok(rustProducts.every((entry) => entry.status === "In development" && entry.version === null));
    assert.ok(rustProducts.every((entry) => entry.links[0]?.href === "/programs"));
    assert.equal(productRows.find((p) => p.slug === "rust-agent-framework")?.name, "ThinkGraph");
    const programRows = await db.select().from(programs);
    assert.equal(programRows.length, 1);
    assert.equal(programRows[0].status, "Open");
    assert.equal(programRows[0].website, "https://t.me/+xBmnL8ng85cyMDY1");
    assert.equal((await db.select().from(news)).length, 0);
    const applied = await client`select id from drizzle.__drizzle_migrations`;
    assert.equal(applied.length, migrations.length);

    await t.test("RFP and paper conversations remain isolated and retain nested replies", async () => {
      const subject = { rfpSlug: paper.slug }; // deliberately shares a slug with a paper
      const input = { author: "Test", handle: "test", body: "Discuss the proposal." };
      const root = await addComment(subject, { ...input, anchor: "proposed-design" });
      const reply = await addComment({ rfpSlug: "core-types-and-models" }, { ...input, parentId: root.id, anchor: "respond" });
      assert.equal(reply.rfpSlug, root.rfpSlug, "Public and legacy URLs share one thread.");
      const other = { rfpSlug: "inference-0001-cpu-forward-pass" };
      await addComment(other, input);
      await assert.rejects(addComment(other, { ...input, parentId: root.id }), InvalidReplyError);
      await assert.rejects(addComment(subject, { ...input, parentId: reply.id }), InvalidReplyError);
      await assert.rejects(addComment(subject, { ...input, parentId: paperReply.id }), InvalidReplyError);
      await assert.rejects(addComment({ paperId: paper.id }, { ...input, parentId: root.id }), InvalidReplyError);
      const discussion = await getRfpDiscussion(subject.rfpSlug);
      assert.deepEqual(discussion.map(c => c.id), [root.id]);
      assert.deepEqual(discussion[0].replies?.map(c => c.id), [reply.id]);
      const unchanged = await getPaperBySlug(paper.category, paper.slug);
      assert.deepEqual(unchanged?.discussion.map(c => c.id), [paperReply.id]);
      assert.equal(unchanged?.updated, paper.updated.toISOString());
      assert.deepEqual(await getRfpReplyCounts(), { "core-types-and-models": 2, "cpu-forward-pass": 1 });
      assert.deepEqual(await getRfpAnchorCounts("core-types-and-models"), { "proposed-design": 1, respond: 1 });
      assert.equal(discussion[0].anchor, "proposed-design");
      assert.equal(discussion[0].replies?.[0].anchor, "respond");
      await assert.rejects(addComment(subject, { ...input, anchor: "absent-section" }), InvalidReplyError);
      await assert.rejects(addComment(subject, { ...input, anchor: "q999" }), InvalidReplyError);
      await assert.rejects(addComment(subject, { ...input, anchor: "proposal-00000000-0000-4000-8000-000000000000" }), InvalidReplyError);
      const [offer] = await client`insert into rfp_proposals (rfp_slug, title, author, availability, scope, approach, milestones, verification)
        values (${subject.rfpSlug}, 'Verification', 'Reader', 'Weekends', 'Tests', 'Examples', 'First test', 'Review')
        returning id`;
      const proposalAnchor = "proposal-" + offer.id;
      await assert.rejects(addComment(other, { ...input, anchor: proposalAnchor }), InvalidReplyError);
      await addComment(subject, { ...input, anchor: proposalAnchor });
      assert.equal((await getRfpAnchorCounts(subject.rfpSlug))[proposalAnchor], 1);
      assert.equal((await getRfpDiscussion(other.rfpSlug))[0].anchor, null);
      await assert.rejects(
        client`update comments set anchor = 'summary' where id = ${paperReply.id}`, { code: "23514" }
      );
      await assert.rejects(
        client`insert into comments (author, handle, body) values ('Test', 'test', 'missing subject')`,
        { code: "23514" }
      );
      await assert.rejects(
        client`insert into comments (paper_id, rfp_slug, author, handle, body)
          values (${paper.id}, ${paper.slug}, 'Test', 'test', 'two subjects')`, { code: "23514" }
      );
    });

    await t.test("the catalogue preserves editorial work and conversations", async () => {
      const catalogue = await listAdminRfps();
      assert.deepEqual((await getRfps()).map(r => r.slug), catalogue.map(r => r.slug));

      const architecture = catalogue.find(r => r.id === "TG-0001")!;
      const types = catalogue.find(r => r.id === "TG-0002")!;
      await assert.rejects(updateRfp(types.slug, { listed: false, revision: types.revision }), { status: 409 });
      const circular = architecture.markdown.replace("- Depends on:", "- Depends on: RFP 0002");
      await assert.rejects(updateRfp(architecture.slug, { markdown: circular, revision: architecture.revision }), { status: 400 });
      const absent = types.markdown.replace("RFP 0001", "RFP 9999");
      await assert.rejects(updateRfp(types.slug, { markdown: absent, revision: types.revision }), { status: 400 });

      const input = {
        project: "thinkgraph" as const, filename: "9003-editor-example.md", listed: false,
        markdown: "# RFP 9003: Editor example\n\n## Summary\n\nAn independent design.",
      };
      // Two concurrent requests for the same reference but different URL suffixes.
      const creations = await Promise.allSettled([
        createRfp(input), createRfp({ ...input, filename: "9003-other-title.md" }),
      ]);
      const successes = creations.filter(r => r.status === "fulfilled");
      assert.equal(successes.length, 1);
      assert.equal(creations.find(r => r.status === "rejected")?.reason.status, 409);
      const entry = successes[0].value;
      assert.equal(await getRfp(entry.slug), undefined);
      const comment = { author: "Test", handle: "test", body: "Discussion attached to a stable URL." };
      await assert.rejects(addComment({ rfpSlug: entry.slug }, comment), { status: 404 });
      await assert.rejects(updateRfp(entry.slug, { revision: 1, markdown: "# RFP 9003: No summary", listed: true }), { status: 400 });

      const publication = await updateRfp(entry.slug, { listed: true, revision: 1 });
      const reply = await addComment({ rfpSlug: entry.slug }, comment);
      const edits = await Promise.allSettled(["First editor", "Second editor"].map(title =>
        updateRfp(entry.slug, { markdown: input.markdown.replace("Editor example", title), revision: publication.revision })
      ));
      assert.equal(edits.filter(r => r.status === "fulfilled").length, 1);
      assert.equal(edits.find(r => r.status === "rejected")?.reason.status, 409);
      const latest = edits.find(r => r.status === "fulfilled")!.value;
      assert.equal((await getRfp(entry.slug))?.title, latest.title);
      const hidden = await updateRfp(entry.slug, { listed: false, revision: latest.revision });
      assert.equal(await getRfp(hidden.slug), undefined);
      assert.deepEqual((await getRfpDiscussion(hidden.slug)).map(c => c.id), [reply.id]);
      await assert.rejects(addComment({ rfpSlug: hidden.slug }, comment), { status: 404 });
      await migrate();
      assert.equal((await listAdminRfps()).find(r => r.slug === hidden.slug)?.revision, hidden.revision);
      const restored = await updateRfp(hidden.slug, { revision: hidden.revision, listed: true });
      assert.equal((await getRfp(restored.slug))?.title, latest.title);
      assert.deepEqual((await getRfpDiscussion(restored.slug)).map(c => c.id), [reply.id]);
    });

    await t.test("published URLs, build proposal windows and editorial decisions survive revisions", async () => {
      const original = await getRfp("thinkgraph-0001");
      assert.equal(original?.slug, "framework-architecture");
      assert.equal((await getRfp(original!.storageSlug))?.slug, original?.slug);
      assert.deepEqual(original?.unblocks, ["TG-0002"]);
      const markdown = "# RFP 0020: Message types\n- Status: Open for proposals\n\n## Overview\n\nBuild a schema.";
      const record = await createRfp({ project: "inference", filename: "0020-framework-architecture.md", markdown, listed: true });
      assert.equal(record.slug, "inference-framework-architecture");
      const offer = { title: "A small implementation", author: "Reader", scope: "Types", availability: "Weekly",
        approach: "Use an enum", milestones: "Types then tests", verification: "Type checks" };
      const { id } = await submitOffer(record.slug, offer);
      assert.equal((await getRfp(record.slug))?.proposalCount, 1);
      assert.equal((await listOffersForReview(record.slug))[0].title, offer.title);
      await reviewOffer(record.slug, id, "In review", "New");
      await assert.rejects(reviewOffer(record.slug, id, "Accepted", "New"), {status:409});
      assert.equal((await getRfp(record.slug))?.proposals[0].state, "In review");
      const expired = await updateRfp(record.slug, {revision:1, markdown:markdown.replace("- Status:", "- Closes: 2000-01-01\n- Status:")});
      await assert.rejects(submitOffer(record.slug, offer), {status:409});
      const accepted = await updateRfp(record.slug, {revision:expired.revision, markdown:markdown.replace("Open for proposals", "Accepted")});
      assert.ok(accepted.decisionDate);
      assert.equal(accepted.history[0].message, "Changed status to Accepted");
      const archived = await updateRfp(record.slug, {revision:accepted.revision, listed:false});
      await assert.rejects(submitOffer(archived.slug, offer), {status:404});
      assert.equal(await getRfp(archived.slug), undefined);
    });
  } finally {
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
    await client.end();
  }
});

test("Implementation and In development are accepted without changing existing values", () => {
  for (const kind of ["Original", "Survey", "implementation"]) {
    assert.equal(kindSchema.parse(kind), kind);
  }
  assert.equal(kindLabel("implementation"), "Implementation");
  assert.equal(kindSchema.safeParse("unknown").success, false);
  for (const status of ["Alpha", "Beta", "Stable", "In development"]) {
    assert.equal(productStatusSchema.parse(status), status);
  }
});
