import { expect, test, type Page } from "@playwright/test";

const messages = "/rfps/thinkgraph-0001-typed-messages";
const checkpoints = "/rfps/thinkgraph-0002-checkpoints";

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
    const n = await rows.count();
    await expect(count).toHaveText(`Showing ${n} ${n === 1 ? "RFP" : "RFPs"}`);
  }
  const cpu = rows.filter({ has: page.getByText("IE-0001", { exact: true }) });
  await expect(cpu.getByText("Starter draft", { exact: true })).toBeVisible();
  await expect(rows.filter({ has: page.getByText("TG-0001", { exact: true }) }).getByText("Starter draft", { exact: true })).toBeVisible();
  await expectCountMatchesRows();
  await expectFitsViewport(page);

  await listing.getByRole("link", { name: "ThinkGraph", exact: true }).click();
  await expect(page).toHaveURL(/\/rfps\?project=thinkgraph$/);
  await expect(cpu).toHaveCount(0);
  await expect(rows.filter({ has: page.getByText("TG-0002", { exact: true }) })).toBeVisible();
  await expectCountMatchesRows();
  await listing.getByRole("link", { name: "Accepted", exact: true }).click();
  await expect(page).toHaveURL(/project=thinkgraph&status=accepted/);
  await expect(count).toHaveText("Showing 0 RFPs");
  await expect(rows).toHaveCount(0);

  await listing.getByRole("link", { name: "Recently updated" }).click();
  await expect(page).toHaveURL(/project=thinkgraph&status=accepted&sort=updated/);
  await page.reload();
  await expect(listing.getByRole("link", { name: "Recently updated" })).toHaveAttribute("aria-current", "true");
  await listing.getByRole("link", { name: "Clear filters" }).click();
  await expect(cpu).toBeVisible();
  await expectCountMatchesRows();
});

test("a proposal has navigable sections, a rendered diagram, table and conversation", async ({ page, isMobile }) => {
  await open(page, messages);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText("Typed messages between graph nodes");
  await expect(page.locator("main article > header").getByText("Starter draft", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("TG-0001");
  if (isMobile) await page.locator("summary").filter({ hasText: "Table of contents" }).click();
  const toc = page.getByRole("navigation", { name: "Table of contents" });
  const section = toc.getByRole("link", { name: "Message boundary" });
  await section.click();
  await expect(page).toHaveURL(/#message-boundary$/);
  await expect(page.getByRole("heading", { name: /Message boundary/ })).toBeInViewport();
  const diagram = page.locator("figure").filter({ has: page.getByText("Diagram", { exact: true }) });
  await diagram.scrollIntoViewIfNeeded();
  await expect(diagram.locator("svg[viewBox]")).toBeVisible({ timeout: 20_000 });
  await expect(diagram.locator("svg")).toContainText("Tool runner");
  await expect(page.getByRole("columnheader", { name: "Required fields" })).toBeVisible();
  await expectFitsViewport(page);
  await expect(page.locator("section#conversation")).toContainText("The conversation");
  await expect(page.getByRole("button", { name: /post reply/i })).toBeVisible();
});

test("dependencies link to their designs and dependents link back", async ({ page }) => {
  await open(page, checkpoints);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText("Checkpoints between graph steps");
  const dependency = page.getByRole("link", { name: "TG-0001", exact: true });
  await expect(dependency).toHaveAttribute("href", messages);
  await dependency.click();
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText("Typed messages between graph nodes");

  const related = page.locator("section").filter({ has: page.getByRole("heading", { name: "Related RFPs" }) });
  const dependent = related.getByRole("link", { name: /TG-0002/ });
  await expect(dependent).toHaveAttribute("href", checkpoints);
  await dependent.click();
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText("Checkpoints between graph steps");
});
