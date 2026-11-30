import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import test from "node:test";
import postgres from "postgres";
import { hashPassword } from "../src/lib/password";
import { RFP_PAGE_SIZE } from "../src/lib/rfps/listing";
import type { AdminRfp } from "../src/db/rfps";

function localUrl(value: string | undefined, name: string) {
  assert.ok(value, `Set ${name} to the disposable local test environment.`);
  const url = new URL(value);
  assert.ok(["127.0.0.1", "[::1]", "localhost"].includes(url.hostname), `${name} must point to loopback.`);
  return url;
}

// Uses normal HTTP login and write endpoints. The unique test account also
// ensures the preview serves the same disposable database supplied here.
test("admin RFP lifecycle protects drafts, updates public pages and preserves discussions", async (t) => {
  const origin = localUrl(process.env.RFP_ADMIN_TEST_URL, "RFP_ADMIN_TEST_URL").origin;
  const database = localUrl(process.env.TEST_DATABASE_URL, "TEST_DATABASE_URL");
  const db = postgres(database.href, { max: 1, prepare: false });
  const token = randomUUID();
  const email = `rfp-http-${token}@example.invalid`;
  const password = randomUUID();
  const createdSlugs: string[] = [];
  t.after(async () => {
    try {
      await db.begin(async (tx) => {
        if (createdSlugs.length) {
          await tx`delete from comments where rfp_slug in ${tx(createdSlugs)}`;
          await tx`delete from rfps where slug in ${tx(createdSlugs)}`;
        }
        await tx`delete from admins where email = ${email}`;
      });
    } finally {
      await db.end();
    }
  });

  const collection = "/api/admin/rfps";
  const request = (path: string, method = "GET", data?: unknown, cookie = "") =>
    fetch(origin + path, {
      method,
      headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) },
      body: data === undefined ? undefined : JSON.stringify(data),
    });

  for (const [path, method] of [
    [collection, "GET"], [collection, "POST"], [collection + "/missing", "PATCH"],
    ["/api/admin/revalidate", "POST"],
  ]) {
    assert.equal((await request(path, method)).status, 401);
  }
  assert.equal((await request(collection, "GET", undefined, "giksn_admin=%")).status, 401);

  await db`insert into admins(email, password_hash) values (${email}, ${await hashPassword(password)})`;
  const login = await request("/api/admin/login", "POST", { email, password });
  assert.equal(login.status, 200, "Login must use the same disposable database as the server.");
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  const admin = (path: string, method = "GET", data?: unknown) => request(path, method, data, cookie);

  const index = await admin(collection);
  assert.equal(index.status, 200);
  assert.match(index.headers.get("cache-control") ?? "", /no-store/);
  const { rfps }: { rfps: AdminRfp[] } = await index.json();
  const used = new Set(rfps.filter(rfp => rfp.project === "thinkgraph").map(rfp => rfp.number));
  const free = Array.from({ length: 9000 }, (_, n) => String(1000 + n)).filter(n => !used.has(n));
  assert.ok(free.length >= 2, "The test needs two unused references in its disposable catalogue.");
  const [number] = free.splice(randomInt(free.length), 1);
  const dependentNumber = free[randomInt(free.length)];
  const filename = `${number}-http-test-${token}.md`;
  const title = `Publication test ${token}`;
  const header = `# RFP ${number}: ${title}`;
  const candidate = { project: "thinkgraph", filename, markdown: header };
  const malformed = await fetch(origin + collection, { method: "POST", headers: { cookie }, body: "{" });
  assert.equal(malformed.status, 400);
  assert.equal((await admin(collection, "POST", { ...candidate, project: "unknown" })).status, 422);
  assert.equal((await admin(collection, "POST", { ...candidate, markdown: header + "\n- Status: Unknown" })).status, 422);
  assert.equal((await admin(collection, "POST", { ...candidate, markdown: header + "\n- Status: Accepted\n- Starter: yes" })).status, 422);
  assert.equal((await admin(collection, "POST", { ...candidate, markdown: header + "\n- Created: 2026-02-30" })).status, 422);

  const created = await admin(collection, "POST", candidate);
  assert.equal(created.status, 201);
  const { rfp: draft }: { rfp: AdminRfp } = await created.json();
  createdSlugs.push(draft.storageSlug);
  assert.equal(draft.listed, false);
  assert.equal(draft.status, "Draft");
  assert.equal(draft.filename, filename);
  assert.equal((await admin(collection, "POST", candidate)).status, 409);
  const patch = (data: unknown) => admin(collection + "/" + draft.slug, "PATCH", data);
  const path = "/rfps/" + draft.slug;
  const image = path + "/opengraph-image";
  const comment = { author: "Test reader", handle: "test", body: "Please clarify the proposed interface." };
  const reply = () => request("/api" + path + "/comments", "POST", comment);

  async function assertListingVisibility(listed: boolean) {
    const [{ total }] = await db<{ total: number }[]>`select count(*)::int as total from rfps where listed`;
    // Check the former last page as well when hiding a row removes an entire page.
    const pages = Math.max(1, Math.ceil((total + (listed ? 0 : 1)) / RFP_PAGE_SIZE));
    let appearances = 0;
    for (let page = 1; page <= pages; page++) {
      const listing = await request(page === 1 ? "/rfps" : "/rfps?page=" + page);
      assert.equal(listing.status, 200);
      if ((await listing.text()).includes('href="' + path + '"')) appearances++;
    }
    assert.equal(appearances, listed ? 1 : 0, "Public listing pages containing the RFP");
  }

  async function assertPublic(listed: boolean) {
    await assertListingVisibility(listed);
    const [sitemap, detail, graphic] = await Promise.all([
      fetch(origin + "/sitemap.xml"), fetch(origin + path), fetch(origin + image),
    ]);
    assert.equal(sitemap.status, 200);
    assert.equal((await sitemap.text()).includes(path + "</loc>"), listed, "Sitemap visibility");
    const html = await detail.text();
    assert.equal(html.includes(title), listed, "Detail visibility");
    if (listed) {
      assert.equal(detail.status, 200);
      assert.equal(graphic.status, 200);
      assert.match(graphic.headers.get("content-type") ?? "", /image\/png/);
    } else {
      // A streamed App Router notFound response can carry a 200 status + noindex.
      assert.ok(detail.status === 404 || (detail.status === 200 && html.includes('name="robots" content="noindex"')));
      assert.equal(graphic.status, 404, "Unpublished share image");
    }
    await graphic.arrayBuffer();
    return html;
  }

  await assertPublic(false);
  assert.equal((await reply()).status, 404);
  const dependentTitle = `Dependent design ${token}`;
  const dependent = {
    project: "thinkgraph", filename: `${dependentNumber}-dependency-${token}.md`, listed: true,
    markdown: `# RFP ${dependentNumber}: ${dependentTitle}\n- Depends on: TG-${number}\n\n## Summary\n\nRequires the proposed interface.`,
  };
  assert.equal((await admin(collection, "POST", dependent)).status, 409, "Public designs cannot depend on hidden drafts.");
  assert.equal((await patch({ revision: draft.revision })).status, 422);
  assert.equal((await patch({ filename: "2000-other.md", revision: draft.revision })).status, 422);
  assert.equal((await patch({ listed: true, revision: draft.revision })).status, 400, "Public RFPs need a summary.");
  const markdown = header + "\n- Status: Draft\n- Starter: yes\n\n## Summary\n\nA concrete proposed interface for testing.";
  const published = await patch({ markdown, listed: true, revision: draft.revision });
  assert.equal(published.status, 200);
  const { rfp: live }: { rfp: AdminRfp } = await published.json();
  assert.equal(live.starter, true);
  assert.equal(live.status, "Draft");
  await assertPublic(true);
  assert.equal((await patch({ listed: false, revision: draft.revision })).status, 409, "Stale revision");
  assert.equal((await reply()).status, 201);
  const related = await admin(collection, "POST", dependent);
  assert.equal(related.status, 201);
  const { rfp: child }: { rfp: AdminRfp } = await related.json();
  createdSlugs.push(child.storageSlug);
  assert.ok((await (await fetch(origin + path)).text()).includes("/rfps/" + child.slug), "Cached parent picks up the dependent.");
  assert.equal((await patch({ listed: false, revision: live.revision })).status, 409, "Published dependents keep their target visible.");
  assert.equal((await admin(collection + "/" + child.slug, "PATCH", { listed: false, revision: child.revision })).status, 200);
  assert.ok(!(await (await fetch(origin + path)).text()).includes("/rfps/" + child.slug), "Archived dependent disappears from the parent.");

  // An edit changes the body and status while retaining the stable URL and thread.
  const accepted = markdown.replace("Status: Draft", "Status: Accepted").replace("Starter: yes", "Starter: no");
  const updated = await patch({ markdown: accepted, revision: live.revision });
  assert.equal(updated.status, 200);
  const { rfp: edited }: { rfp: AdminRfp } = await updated.json();
  assert.equal(edited.starter, false);
  assert.equal(edited.status, "Accepted");
  assert.equal(edited.slug, draft.slug);
  const editedHtml = await assertPublic(true);
  assert.ok(editedHtml.includes(comment.body));
  assert.ok(editedHtml.includes("This RFP was accepted."));

  const archive = await patch({ listed: false, revision: edited.revision });
  assert.equal(archive.status, 200);
  const { rfp: archived }: { rfp: AdminRfp } = await archive.json();
  assert.equal(archived.listed, false);
  await assertPublic(false);
  assert.equal((await reply()).status, 404);
  const finalList: { rfps: AdminRfp[] } = await (await admin(collection)).json();
  assert.ok(finalList.rfps.some(rfp => rfp.slug === draft.slug && !rfp.listed));
  assert.equal((await db`select 1 from comments where rfp_slug = ${draft.storageSlug}`).length, 1);
  assert.equal((await admin("/api/admin/revalidate", "POST")).status, 200);
});
