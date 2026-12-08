import { expect, test, type Page } from "@playwright/test";
import { isPhone, openApp, reset } from "./helpers";
// Settings you can search and fold, and the one-time tip about swiping cards.

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await reset(page);
  await page.close();
});

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await expect(page.getByRole("searchbox", { name: "Search settings" })).toBeVisible();
}

test("searching Settings keeps what matches and says when nothing does", async ({ page }) => {
  await openApp(page);
  await openSettings(page);
  const search = page.getByRole("searchbox", { name: "Search settings" });
  await expect(page.getByRole("switch", { name: /Stories row/ })).toBeVisible();

  await search.fill("swipe");
  await expect(page.getByRole("switch", { name: /Swipe cards for Later and read/ })).toBeVisible();
  await expect(page.getByRole("switch", { name: /Stories row/ })).toHaveCount(0);
  // A section with nothing to show leaves the page.
  await expect(page.getByRole("button", { name: "Reading comfort" })).toBeHidden();

  // A section's own name shows all of it.
  await search.fill("reading comfort");
  await expect(page.getByRole("switch", { name: /Bionic reading/ })).toBeVisible();

  await search.fill("zzzzqq");
  await expect(page.getByText("No setting matches")).toBeVisible();

  await search.fill("");
  await expect(page.getByRole("switch", { name: /Stories row/ })).toBeVisible();
  await expect(page.getByText("No setting matches")).toHaveCount(0);
});

test("a section can be folded, and stays folded after a reload", async ({ page }) => {
  await openApp(page);
  await openSettings(page);
  const header = page.getByRole("button", { name: "Personalise", exact: true });
  await expect(header).toHaveAttribute("aria-expanded", "true");
  await header.click();
  await expect(header).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("switch", { name: /Stories row/ })).toBeHidden();

  await page.reload();
  await openSettings(page);
  await expect(page.getByRole("button", { name: "Personalise", exact: true })).toHaveAttribute(
    "aria-expanded",
    "false"
  );
  await page.getByRole("button", { name: "Personalise", exact: true }).click();
  await expect(page.getByRole("switch", { name: /Stories row/ })).toBeVisible();
});

test("a phone is told once that swipes can be set up", async ({ page }, info) => {
  test.skip(!isPhone(info), "a phone tip");
  // Automated browsers skip the tip; this one is let through, with a clock to spare.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => false });
  });
  await page.clock.install();
  await page.goto("/reader");
  await expect(page.locator("[data-article-id]").first()).toBeVisible({ timeout: 60_000 });
  await page.clock.fastForward(31_000);
  await expect(page.getByText("Tip: hold a card for quick actions")).toBeVisible();
  await page.getByRole("button", { name: "Open settings" }).click();
  await expect(page.getByRole("searchbox", { name: "Search settings" })).toBeVisible();

  // Once: coming back later it does not return.
  await page.reload();
  await page.clock.install();
  await page.clock.fastForward(60_000);
  await expect(page.getByText("Tip: hold a card for quick actions")).toHaveCount(0);
});
