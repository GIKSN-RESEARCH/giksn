import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

test("page controls move through the filtered catalogue and reset when a filter changes", async ({ baseURL, page, isMobile }) => {
  const connection = process.env.RFP_E2E_DATABASE_URL;
  test.skip(!connection, "Pagination fixtures need a disposable local preview database.");
  const database = new URL(connection!);
  const loopback = ["127.0.0.1", "localhost", "[::1]"];
  if (!loopback.includes(database.hostname) || !loopback.includes(new URL(baseURL!).hostname) ||
      !/(?:test|preview|e2e)/i.test(database.pathname) || !["postgresql:", "postgres:"].includes(database.protocol)) {
    throw new Error("Pagination fixtures require a loopback site and a local test or preview database.");
  }
  const sql = postgres(connection!, { max: 1 });
  const project = isMobile ? "inference" : "thinkgraph";
  const run = randomUUID();
  let slugs: string[] = [];
  try {
    slugs = await sql.begin(async (tx) => {
      await tx`lock table rfps in share row exclusive mode`;
      const free = await tx<{ n: number }[]>`select n from generate_series(9300, 9999) as n
        where not exists (select 1 from rfps where project = ${project} and left(filename, 4) = n::text) limit 11`;
      if (free.length < 11) throw new Error("Need eleven unused reference numbers for local pagination fixtures.");
      const records = free.map(({ n }) => {
        const suffix = "pagination-" + run + "-" + n;
        return {
          slug: project + "-" + n + "-" + suffix, filename: n + "-" + suffix + ".md",
          project, public_slug: suffix, listed: true,
          markdown: "# RFP " + n + ": Pagination fixture " + n + "\n- Status: Closed\n\n## Summary\n\nA test entry.",
        };
      });
      await tx`insert into rfps ${tx(records, "slug", "project", "filename", "public_slug", "listed", "markdown")}`;
      return records.map((rfp) => rfp.slug);
    });
    const query = "/rfps?project=" + project + "&status=closed";
    await page.goto(query);
    await page.getByRole("button", { name: "Decline", exact: true }).click();
    const listing = page.getByRole("region", { name: "RFP listing" });
    const pages = page.getByRole("navigation", { name: "RFP pages" });
    const count = Number((await listing.locator("[aria-live]").innerText()).match(/\d+/)?.[0]);
    expect(count).toBeGreaterThanOrEqual(11);
    await expect(listing.getByRole("article")).toHaveCount(10);
    await expect(pages.getByRole("button", { name: /Previous/ })).toBeDisabled();
    await pages.getByRole("link", { name: /Next/ }).click();
    await expect(page).toHaveURL(/&page=2$/);
    await expect(pages).toContainText("Page 2 of " + Math.ceil(count / 10));
    if (count > 20) await page.goto(query + "&page=" + Math.ceil(count / 10));
    await expect(pages.getByRole("button", { name: /Next/ })).toBeDisabled();
    await expect(listing.getByRole("article")).toHaveCount((count - 1) % 10 + 1);
    await listing.getByRole("button", { name: "Accepted", exact: true }).click();
    await expect(page).toHaveURL(new RegExp("project=" + project + "&status=accepted$"));
  } finally {
    try {
      if (slugs.length) await sql`delete from rfps where slug in ${sql(slugs)}`;
    } finally {
      await sql.end();
    }
  }
});
