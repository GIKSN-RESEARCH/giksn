import { randomInt, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

test("post a section reply and follow a direct question filter", async ({ page, baseURL }) => {
  const database = process.env.RFP_E2E_DATABASE_URL;
  test.skip(!database, "Provide an isolated local preview database for reply creation.");
  const url = new URL(database!);
  const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
  if (!local.has(url.hostname) || !local.has(new URL(baseURL!).hostname) || !/(test|preview|e2e)/i.test(url.pathname)) {
    throw new Error("This test requires a local preview server and disposable local database.");
  }
  const db = postgres(database!, { max: 1 });
  const slug = "reply-test-" + randomUUID();
  const used = new Set((await db`select left(filename, 4) as number from rfps where project = 'thinkgraph'`).map(row => row.number));
  const free = Array.from({ length: 9000 }, (_, i) => String(i + 1000)).filter(n => !used.has(n));
  const number = free[randomInt(free.length)];
  const key = "thinkgraph-" + number + "-" + slug;
  const body = ["# RFP " + number + ": Reply targets", "", "## Summary", "Try replies in isolation.",
    "## Background", "Notes.", "## Open questions", "- Which input would exercise both paths?"].join("\n");
  const path = "/rfps/" + slug;
  try {
    await db`insert into rfps (slug, public_slug, project, filename, markdown, listed)
      values (${key}, ${slug}, 'thinkgraph', ${number + "-" + slug + ".md"}, ${body}, true)`;
    await page.goto(path);
    await page.getByRole("button", { name: "Decline", exact: true }).click();
    const conversation = page.locator("#conversation");
    const composer = conversation.locator("form");
    await composer.getByLabel("Reply to section").selectOption("open-questions");
    await composer.getByLabel("Your name").fill("Preview reader");
    await composer.getByLabel("Handle").fill("reader");
    await composer.getByRole("textbox", { name: "Reply", exact: true }).fill("Check both inputs.");
    await composer.getByRole("button", { name: /Post reply/ }).click();
    await expect(conversation.getByRole("link", { name: "on 03 · Open questions" })).toBeVisible();
    await expect(page.locator("#open-questions").getByRole("link", { name: "1 reply" })).toBeVisible();
    const unsent = conversation.getByRole("textbox", { name: "Reply", exact: true });
    await unsent.fill("Keep this draft while replying elsewhere.");
    await conversation.getByRole("button", { name: "Reply", exact: true }).click();
    const child = conversation.locator("li form");
    await child.getByLabel("Reply to section").selectOption("q1");
    await child.getByLabel("Your name").fill("Another reader");
    await child.getByLabel("Handle").fill("second");
    await child.getByRole("textbox", { name: "Your reply", exact: true }).fill("Use an empty input.");
    await child.getByRole("button", { name: /Post reply/ }).click();
    await expect(conversation.getByText("Use an empty input.", { exact: true })).toBeVisible();
    await expect(unsent).toHaveValue("Keep this draft while replying elsewhere.");
    await page.locator("#q1").getByRole("link", { name: /1 reply/ }).click();
    await expect(page).toHaveURL(/\?on=q1#conversation$/);
    await expect(conversation.getByText("Use an empty input.", { exact: true })).toBeVisible();
    await expect(conversation.getByText("Check both inputs.", { exact: true })).toHaveCount(0);
    await expect(conversation.getByLabel("Reply to section")).toHaveValue("q1");
    await conversation.getByRole("link", { name: "on Q1" }).click();
    await expect(page.locator("#q1")).toBeInViewport();
    await conversation.getByRole("link", { name: "Show all replies" }).click();
    await expect(conversation.getByText("Check both inputs.", { exact: true })).toBeVisible();
  } finally {
    await db.begin(async tx => {
      await tx`delete from comments where rfp_slug = ${key}`;
      await tx`delete from rfps where slug = ${key}`;
    });
    await db.end();
  }
});
