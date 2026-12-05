import { expect, test, type Page } from "@playwright/test";

const architecture = "/rfps/framework-architecture";
const runtime = "/rfps/graph-runtime";
const checkpoints = "/rfps/checkpointing";

async function open(page: Page, url: string) {
  await page.goto(url);
  await page.getByRole("button", { name: "Decline", exact: true }).click();
}

async function expectFitsViewport(page: Page) {
  const { width, scrollWidth, overflow } = await page.evaluate(() => {
    const root = document.documentElement;
    const overflow = [...document.querySelectorAll("body *")].filter((element) => {
      if (element.getBoundingClientRect().right <= root.clientWidth + 1) return false;
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowX !== "visible" && parent.clientWidth <= root.clientWidth) return false;
      }
      return true;
    }).slice(0, 6).map((element) => element.tagName + ": " + element.textContent?.trim().slice(0, 60));
    return { width: root.clientWidth, scrollWidth: root.scrollWidth, overflow };
  });
  expect(scrollWidth, overflow.join("\n")).toBeLessThanOrEqual(width);
}

test("filters and sorting retain their state across navigation", async ({ page }) => {
  await open(page, "/rfps");
  const listing = page.getByRole("region", { name: "RFP listing" });
  const rows = listing.getByRole("article");
  const count = listing.locator("[aria-live]");

  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText("Designs before code.");
  async function expectCountMatchesRows() {
    await expect(count).toHaveText(/^Showing \d+ RFPs?$/);
    const total = Number((await count.innerText()).match(/\d+/)?.[0]);
    await expect(rows).toHaveCount(Math.min(total, 10));
  }
  const cpu = rows.filter({ has: page.getByText("IE-0001", { exact: true }) });
  await expect(cpu).toHaveCount(0);
  await expect(rows.first()).toContainText("TG-0001");
  await expect(rows.nth(1)).toContainText("TG-0002");
  await expect(rows.nth(2)).toContainText("TG-0003");
  await expect(rows.first()).toContainText("Open for proposals");
  await expectCountMatchesRows();
  await expectFitsViewport(page);

  await listing.getByRole("button", { name: "ThinkGraph", exact: true }).click();
  await expect(page).toHaveURL(/\/rfps\?project=thinkgraph$/);
  await expect(cpu).toHaveCount(0);
  await expect(rows.filter({ has: page.getByText("TG-0002", { exact: true }) })).toBeVisible();
  await expectCountMatchesRows();
  await listing.getByRole("button", { name: "Accepted", exact: true }).click();
  await expect(page).toHaveURL(/project=thinkgraph&status=accepted/);
  await expect(count).toHaveText("Showing 0 RFPs");
  await expect(rows).toHaveCount(0);

  const sort = listing.getByRole("combobox", { name: "Sort RFPs" });
  await sort.click();
  await expect(listing.getByRole("option", { name: "Closing date", selected: true })).toBeVisible();
  await expectFitsViewport(page);
  await listing.getByRole("option", { name: "Number", exact: true }).click();
  await expect(page).toHaveURL(/project=thinkgraph&status=accepted&sort=number/);
  await sort.press("ArrowDown");
  await sort.press("ArrowUp");
  await sort.press("Escape");
  await expect(sort).toHaveAttribute("aria-expanded", "false");
  await expect(sort).toBeFocused();
  await expect(sort).toHaveText(/Number/i);
  await sort.press("End");
  await sort.press("Enter");
  await expect(page).toHaveURL(/project=thinkgraph&status=accepted&sort=updated/);
  await page.reload();
  await expect(sort).toHaveText(/Recently updated/i);
  await listing.getByRole("link", { name: "Clear filters" }).click();
  await expect(rows.first()).toContainText("TG-0001");
  await expectCountMatchesRows();
});

test("a proposal has navigable sections, a rendered diagram, table and conversation", async ({ page, isMobile }) => {
  await open(page, architecture);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText("ThinkGraph architecture and product map");
  await expect(page.locator("main article > header").getByText("Open for proposals", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("TG-0001");
  // Full-page captures and readers jumping straight to a section need the SVG before scrolling.
  const diagram = page.locator("figure.rfp-figure").first();
  await expect(diagram.locator("svg[viewBox]")).toBeVisible({ timeout: 20_000 });
  await expect(diagram.locator("svg")).toContainText("Retrieval");
  await expect(diagram.locator("figcaption")).toContainText("How the products layer");
  if (isMobile) await page.locator("summary").filter({ hasText: "Contents" }).click();
  const toc = page.getByRole("navigation", { name: "Contents" });
  const section = toc.getByRole("link", { name: "Proposed design" });
  await section.click();
  await expect(page).toHaveURL(/#proposed-design$/);
  await expect(page.getByRole("heading", { name: /Proposed design/ })).toBeInViewport();
  await expect(section).toHaveAttribute("aria-current", "location");
  await page.locator("#how-it-will-be-verified").evaluate(el => el.scrollIntoView({block:"start"}));
  await expect(toc.getByRole("link", { name: "How it will be verified" })).toHaveAttribute("aria-current", "location");
  await expect(page.getByRole("columnheader", { name: "Product", exact: true })).toBeVisible();
  await expectFitsViewport(page);
  await expect(page.locator("section#conversation")).toContainText("The conversation");
  await expect(page.getByRole("button", { name: /post reply/i })).toBeVisible();
});

test("dependencies link to their designs and dependents link back", async ({ page }) => {
  await open(page, checkpoints);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText("Checkpointing, persistence and time travel");
  const metadata = page.getByRole("region", { name: "RFP metadata" });
  const dependency = metadata.getByRole("link", { name: "TG-0005", exact: true });
  await expect(dependency).toHaveAttribute("href", runtime);
  await dependency.click();
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText("The graph runtime");
  const diagram = page.locator(".rfp-diagram");
  await expect(diagram.locator("svg")).toBeVisible();
  if (page.viewportSize()!.width >= 1440) {
    expect(await diagram.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await page.getByRole("button", { name: "View source" }).click();
  await expect(page.locator(".rfp-figure pre")).toContainText("flowchart LR");
  await page.getByRole("button", { name: "Hide source" }).click();
  const dependent = metadata.getByRole("link", { name: /TG-0006/ });
  await expect(dependent).toHaveAttribute("href", checkpoints);
  await dependent.click();
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText("Checkpointing, persistence and time travel");
});

test("contents and metadata stay together while reading an RFP", async ({ page, isMobile }) => {
  await open(page, architecture);
  const sidebar = page.getByRole("complementary", { name: "RFP sidebar" });
  const metadata = page.getByRole("region", { name: "RFP metadata" });
  if (isMobile) {
    await expect(sidebar.locator("summary")).toHaveText("Contents");
    await expect(sidebar.locator("summary")).toBeVisible();
    await expect(sidebar.getByRole("region", { name: "RFP metadata" })).toHaveCount(0);
    await metadata.scrollIntoViewIfNeeded();
    await expect(metadata).toBeInViewport();
    return;
  }

  await page.setViewportSize({ width: 1024, height: 620 });
  const contents = sidebar.getByRole("heading", { name: "Contents" });
  const top = (element: typeof sidebar) => element.evaluate(el => el.getBoundingClientRect().top);
  await sidebar.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top + 100));
  const contentsTop = await top(contents);
  const metadataTop = await top(metadata);
  await page.evaluate(() => window.scrollBy(0, 240));
  expect(await top(contents)).toBeCloseTo(contentsTop, 0);
  expect(await top(metadata)).toBeCloseTo(metadataTop, 0);

  await sidebar.evaluate(el => el.scrollBy(0, 120));
  expect(await top(contents)).toBeCloseTo(contentsTop - 120, 0);
  expect(await top(metadata)).toBeCloseTo(metadataTop - 120, 0);
  const citation = sidebar.getByRole("heading", { name: "Cite this RFP" });
  await citation.scrollIntoViewIfNeeded();
  await expect(citation).toBeInViewport();
});

test("reference and legacy URLs redirect directly and preserve a section filter", async ({ request }) => {
  for (const [ref, target] of [
    ["thinkgraph-0001", architecture],
    ["thinkgraph-0001-typed-messages", "/rfps/core-types-and-models"],
    ["typed-messages", "/rfps/core-types-and-models"],
    ["tg-0011", "/rfps/retrieval"],
    ["checkpoints", checkpoints],
    ["checkpointing-and-durable-state", checkpoints],
    ["thinkgraph-0006-graph-runtime", runtime],
  ]) {
    const res = await request.get("/rfps/" + ref + "?on=q1", { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(new URL(res.headers().location, res.url()).href).toBe(new URL(target + "?on=q1", res.url()).href);
  }
});

test("the inference design sits between integrations and Go in both navigation paths", async ({ page }) => {
  await open(page, "/rfps?page=2");
  const rows = page.getByRole("region", { name: "RFP listing" }).getByRole("article");
  await expect(rows.nth(8)).toContainText("TG-0019");
  await expect(rows.last()).toContainText("IE-0001");
  await rows.last().getByRole("link").click();
  const adjacent = page.getByRole("navigation", { name: "Adjacent RFPs" });
  await expect(adjacent.getByRole("link", { name: /Previous/ })).toHaveAttribute("href", "/rfps/integrations");
  await expect(adjacent.getByRole("link", { name: /Next/ })).toHaveAttribute("href", "/rfps/spec-and-go");
  await expect(page.locator("blockquote.rfp-callout")).toContainText("Guarantee.");
  await expect(page.locator("#q1 a")).toHaveAttribute("href", "?on=q1#conversation");
  await expectFitsViewport(page);
});
