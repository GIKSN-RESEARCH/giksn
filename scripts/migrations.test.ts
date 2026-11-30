import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";
import { eq } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { admins, comments, news, papers, products, programs, rfps } from "../src/db/schema";
import { kindSchema, productStatusSchema } from "../src/lib/validators";
import { kindLabel } from "../src/lib/papers";
import { addComment, getPaperBySlug, getRfpDiscussion, getRfpReplyCounts, InvalidReplyError } from "../src/db/queries";

import { createRfp, getRfp, getRfps, listAdminRfps, updateRfp } from "../src/db/rfps";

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
    await migrate();

    // Selecting through the current ORM schema checks every expected column.
    for (const table of [admins, comments, news, papers, products, programs, rfps]) {
      await db.select().from(table).limit(1);
    }

    const [paper] = await db.insert(papers).values({
      number: 1,
      category: "AI",
      kind: "implementation",
      slug: "thinkgraph-0001-typed-messages",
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
      const root = await addComment(subject, input);
      const reply = await addComment(subject, { ...input, parentId: root.id });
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
      assert.deepEqual(await getRfpReplyCounts(), { [paper.slug]: 2, [other.rfpSlug]: 1 });
      await assert.rejects(
        client`insert into comments (author, handle, body) values ('Test', 'test', 'missing subject')`,
        { code: "23514" }
      );
      await assert.rejects(
        client`insert into comments (paper_id, rfp_slug, author, handle, body)
          values (${paper.id}, ${paper.slug}, 'Test', 'test', 'two subjects')`, { code: "23514" }
      );
    });

    await t.test("the catalogue publishes starter drafts once and preserves editorial work and conversations", async () => {
      const starters = await listAdminRfps();
      assert.deepEqual(starters.map(r => r.id), ["IE-0001", "TG-0001", "TG-0002"]);
      assert.ok(starters.every(r => r.listed && r.revision === 1 && r.markdown.includes("- Starter: yes")));
      assert.deepEqual((await getRfps()).map(r => r.slug), starters.map(r => r.slug));

      const types = starters.find(r => r.id === "TG-0001")!;
      const checkpoints = starters.find(r => r.id === "TG-0002")!;
      await assert.rejects(updateRfp(types.slug, { listed: false, revision: 1 }), { status: 409 });
      const circular = types.markdown.replace("- Status: Draft", "- Status: Draft\n- Depends on: RFP 0002");
      await assert.rejects(updateRfp(types.slug, { markdown: circular, revision: 1 }), { status: 400 });
      const absent = checkpoints.markdown.replace("RFP 0001", "RFP 9999");
      await assert.rejects(updateRfp(checkpoints.slug, { markdown: absent, revision: 1 }), { status: 400 });

      const input = {
        project: "thinkgraph" as const, filename: "0003-editor-example.md", listed: false,
        markdown: "# RFP 0003: Editor example\n\n## Summary\n\nAn independent design.",
      };
      // Two concurrent requests for the same reference but different URL suffixes.
      const creations = await Promise.allSettled([
        createRfp(input), createRfp({ ...input, filename: "0003-other-title.md" }),
      ]);
      const successes = creations.filter(r => r.status === "fulfilled");
      assert.equal(successes.length, 1);
      assert.equal(creations.find(r => r.status === "rejected")?.reason.status, 409);
      const entry = successes[0].value;
      assert.equal(await getRfp(entry.slug), undefined);
      const comment = { author: "Test", handle: "test", body: "Discussion attached to a stable URL." };
      await assert.rejects(addComment({ rfpSlug: entry.slug }, comment), { status: 404 });
      await assert.rejects(updateRfp(entry.slug, { revision: 1, markdown: "# RFP 0003: No summary", listed: true }), { status: 400 });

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
