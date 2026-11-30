import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import postgres from "postgres";
import { hashPassword } from "../src/lib/password";
import { RFP_PAGE_SIZE } from "../src/lib/rfps/listing";

const databaseUrl = process.env.RFP_E2E_DATABASE_URL;
const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
test.use({ trace: "off" });

async function expectUnavailable(request: APIRequestContext, path: string, title: string) {
  await expect.poll(async () => {
    const response = await request.get(path);
    const html = await response.text();
    // App Router may send loading UI before its not-found boundary resolves.
    const missing = response.status() === 404 ||
      (response.status() === 200 && /<meta name="robots" content="noindex"/.test(html));
    return missing && !html.includes(title);
  }).toBe(true);
}

test("an editor saves privately, publishes, edits and unpublishes an RFP", async ({ baseURL, page, request, isMobile }) => {
  test.skip(!databaseUrl, "Set RFP_E2E_DATABASE_URL to the disposable local preview database.");
  test.setTimeout(60_000);
  const database = new URL(databaseUrl!);
  if (!loopback.has(database.hostname) || !loopback.has(new URL(baseURL!).hostname) ||
      !/(?:test|preview|e2e)/i.test(database.pathname) || !["postgresql:", "postgres:"].includes(database.protocol)) {
    throw new Error("Admin E2E tests require a loopback site and a local database named for tests or previews.");
  }

  const sql = postgres(databaseUrl!, { max: 1 });
  const run = randomUUID();
  const email = "rfp-edit-" + run + "@example.invalid";
  const password = randomBytes(24).toString("hex");
  const project = isMobile ? "inference" : "thinkgraph";
  let slug = "";
  const title = "Editorial workflow " + run;
  const revised = "Revised workflow " + run;
  try {
    const [available] = await sql<{ number: string }[]>`
      select n::text as number from generate_series(8400, 8999) as n
      where not exists (select 1 from rfps where project = ${project} and left(filename, 4) = n::text)
      order by random() limit 1
    `;
    if (!available) throw new Error("No free RFP test number in this disposable database.");
    const { number } = available;
    const reference = (project === "thinkgraph" ? "TG" : "IE") + "-" + number;
    const [preceding] = await sql<{ total: number }[]>`
      select count(*)::int as total from rfps where project = ${project} and listed and left(filename, 4) < ${number}
    `;
    const listing = "/rfps?project=" + project + "&sort=number&page=" + (1 + Math.floor(preceding.total / RFP_PAGE_SIZE));
    slug = project + "-" + number + "-test-" + run;
    const path = "/rfps/test-" + run;
    const passwordHash = await hashPassword(password);
    await sql`insert into admins (email, password_hash) values (${email}, ${passwordHash})`;
    await page.goto("/admin");
    await page.getByRole("button", { name: "Decline", exact: true }).click();
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: /Continue/ }).click();
    await page.getByRole("button", { name: "RFPs", exact: true }).click();
    await page.getByRole("button", { name: "Add RFP", exact: true }).click();
    const create = page.getByRole("form", { name: "Create RFP" });
    await create.getByRole("combobox", { name: "Project", exact: true }).selectOption(project);
    await create.getByLabel("Title", { exact: true }).fill(title);
    await create.getByLabel("RFP number").fill(number);
    await create.getByLabel("URL slug").fill("test-" + run);
    await create.getByLabel("Markdown body").fill("## Summary\n\nA private design for reviewing changes.");
    await create.getByLabel("Area", { exact: true }).fill("Runtime");
    await create.getByLabel("Estimated build time").fill("2-4 weeks");
    await create.getByLabel("Skills (comma separated)").fill("Rust, async");
    await create.getByLabel("Starter draft").check();
    await create.getByRole("button", { name: "Save privately" }).click();

    const edit = page.getByRole("form", { name: "Edit RFP" });
    await expect(edit).toBeVisible();
    await expect(edit.getByLabel("RFP number")).toBeDisabled();
    await expect(edit.getByLabel("URL slug")).toBeDisabled();
    await expect(edit.getByLabel("Starter draft")).toBeChecked();
    await expectUnavailable(request, path, title);
    await expect.poll(async () => (await (await request.get("/sitemap.xml")).text()).includes(path)).toBe(false);
    await expect.poll(async () => (await (await request.get(listing)).text()).includes(title)).toBe(false);

    await edit.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(edit.getByText("A private design for reviewing changes.", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await edit.getByRole("button", { name: "Publish RFP", exact: true }).click();
    await expect(edit.getByRole("button", { name: "Unpublish" })).toBeVisible();
    await expect.poll(async () => (await request.get(path)).status()).toBe(200);
    await expect.poll(async () => (await (await request.get("/sitemap.xml")).text()).includes(path)).toBe(true);
    await expect.poll(async () => (await (await request.get(listing)).text()).includes(title)).toBe(true);

    await edit.getByRole("button", { name: "Close", exact: true }).click();
    const editButton = page.getByRole("button", { name: "Edit " + reference + " · " + title, exact: true });
    const row = page.getByRole("listitem").filter({ has: editButton });
    await row.getByRole("button", { name: "Hide RFP " + reference, exact: true }).click();
    await expect(row.getByText(/Private · Draft/)).toBeVisible();
    await expect(row.getByRole("link", { name: "View RFP" })).toHaveCount(0);
    await expectUnavailable(request, path, title);
    await expect.poll(async () => (await (await request.get(listing)).text()).includes(title)).toBe(false);
    await row.getByRole("button", { name: "Show RFP " + reference, exact: true }).click();
    await expect(row.getByRole("link", { name: "View RFP" })).toHaveAttribute("href", path);
    await expect(editButton).toHaveAttribute("aria-expanded", "false");
    await expect.poll(async () => (await (await request.get(listing)).text()).includes(title)).toBe(true);
    await editButton.click();
    await expect(edit.getByLabel("Title", { exact: true })).toHaveValue(title);

    await edit.getByLabel("Title", { exact: true }).fill(revised);
    await edit.getByRole("combobox", { name: "Status", exact: true }).selectOption("Final comment");
    await expect(edit.getByLabel("Starter draft")).not.toBeChecked();
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expect.poll(async () => (await (await request.get(path)).text()).includes(revised)).toBe(true);

    await edit.getByRole("combobox", { name: "Status", exact: true }).selectOption("Open for proposals");
    const today = new Date().toISOString().slice(0, 10);
    await edit.getByLabel("Proposals open", {exact:true}).fill(today);
    await edit.getByLabel("Proposals close", {exact:true}).fill(today);
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expect.poll(async () => (await (await request.get(path)).text()).includes("Send a proposal")).toBe(true);
    const reader = await page.context().newPage();
    await reader.goto(path + "#respond");
    const window = reader.locator("dl[aria-label='Proposal window']");
    const cells = window.locator(":scope > div");
    await expect(cells).toHaveCount(4);
    await expect.poll(() => cells.evaluateAll(nodes => new Set(nodes.map(node => Math.round(node.getBoundingClientRect().top))).size))
      .toBe(isMobile ? 2 : 1);
    await reader.getByText("Start a proposal →", { exact: true }).click();
    const form = reader.locator("form").filter({ has: reader.locator('[name="scope"]') });
    for (const [name, value] of Object.entries({
      title: "Reference implementation", author: "Test contributor", availability: "Five hours weekly.",
      scope: "Build the reference parser.", approach: "Use the documented format.",
      milestones: "First the parser, then fixtures.", verification: "Run the reference suite.",
    })) await form.locator('[name="' + name + '"]').fill(value);
    const submitted = reader.waitForResponse(response => response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api" + path + "/proposals");
    await form.getByRole("button", { name: /submit|send/i }).click();
    expect((await submitted).status()).toBe(201);
    await expect(reader).toHaveURL(/#proposal-[\da-f-]{36}$/);
    const submittedProposal = reader.locator("#proposals > :target");
    await expect(submittedProposal).toContainText("Reference implementation");
    await expect(submittedProposal.locator("summary")).toBeFocused();
    await expect(submittedProposal.locator("summary")).toBeInViewport();
    const offerThread = submittedProposal.getByRole("link", { name: "0 replies" });
    const anchor = new URL(await offerThread.getAttribute("href") ?? "", reader.url()).searchParams.get("on");
    expect("#" + anchor).toBe(new URL(reader.url()).hash);
    const reply = await request.post("/api" + path + "/comments", {data:{
      author:"Local reader",handle:"reader",body:"Which cases will the parser cover?",anchor,
    }});
    expect(reply.status()).toBe(201);
    await reader.reload();
    await reader.locator("#proposals").getByRole("link", { name: "1 reply" }).click();
    await expect(reader.locator("#conversation")).toContainText("Which cases will the parser cover?");
    await reader.close();
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    const review = page.getByRole("region", { name: "Review build proposals" });
    await review.getByText(/Reference implementation.*Test contributor/).click();
    await review.getByLabel("Review status").selectOption("In review");
    await expect(review.getByRole("status")).toHaveText("Review saved.");
    await expect.poll(async () => (await (await request.get(path)).text()).includes("In review")).toBe(true);

    await edit.getByRole("button", { name: "Unpublish" }).click();
    await expect(edit.getByRole("button", { name: "Publish RFP", exact: true })).toBeVisible();
    await expectUnavailable(request, path, revised);
    await expect.poll(async () => (await (await request.get("/sitemap.xml")).text()).includes(path)).toBe(false);
    await expect.poll(async () => (await (await request.get(listing)).text()).includes(revised)).toBe(false);
  } finally {
    try {
      if (slug) {
        await sql`delete from comments where rfp_slug = ${slug}`;
        await sql`delete from rfps where slug = ${slug}`;
      }
      await sql`delete from admins where email = ${email}`;
    } finally {
      await sql.end();
    }
  }
});
