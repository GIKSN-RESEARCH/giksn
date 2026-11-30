import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";
import { eq } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { admins, comments, news, papers, products, programs } from "../src/db/schema";
import { kindSchema, productStatusSchema } from "../src/lib/validators";
import { kindLabel } from "../src/lib/papers";
import { addComment, getPaperBySlug, getRfpDiscussion, getRfpReplyCounts, InvalidReplyError } from "../src/db/queries";

const execFileAsync = promisify(execFile);

test("migrations and the Rust stack seed preserve existing content on rerun", async (t) => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url, "Set TEST_DATABASE_URL to an empty, disposable PostgreSQL database.");

  const client = postgres(url, { max: 1, prepare: false });
  const db = drizzle(client);

  try {
    const tables = await client`
      select table_name from information_schema.tables
      where table_schema in ('public', 'drizzle')
    `;
    assert.equal(tables.length, 0, "Refusing to run against an initialized database.");
    await assert.rejects(client`select * from papers`, { code: "42P01" });

    const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" });
    const migrate = () => execFileAsync("npm", ["run", "db:migrate"], {
      env: { ...process.env, DATABASE_URL: url },
      timeout: 30_000,
    });
    await migrate();

    // Selecting through the current ORM schema checks every expected column.
    for (const table of [admins, comments, news, papers, products, programs]) {
      await db.select().from(table).limit(1);
    }

    const [paper] = await db.insert(papers).values({
      number: 1,
      category: "AI",
      kind: "implementation",
      slug: "migration-check",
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
      // The application opens its connection lazily on the first query.
      const originalUrl = process.env.DATABASE_URL;
      process.env.DATABASE_URL = url;
      try {
        const subject = { rfpSlug: paper.slug }; // deliberately shares a slug with a paper
        const input = { author: "Test", handle: "test", body: "Discuss the proposal." };
        const root = await addComment(subject, input);
        const reply = await addComment(subject, { ...input, parentId: root.id });
        const other = { rfpSlug: "another-rfp" };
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
        assert.deepEqual(await getRfpReplyCounts(), { [paper.slug]: 2, "another-rfp": 1 });
        await assert.rejects(
          client`insert into comments (author, handle, body) values ('Test', 'test', 'missing subject')`,
          { code: "23514" }
        );
        await assert.rejects(
          client`insert into comments (paper_id, rfp_slug, author, handle, body)
            values (${paper.id}, ${paper.slug}, 'Test', 'test', 'two subjects')`, { code: "23514" }
        );
      } finally {
        if (originalUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = originalUrl;
      }
    });
  } finally {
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
