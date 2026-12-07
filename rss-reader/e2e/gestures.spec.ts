import { expect, test, type Page } from "@playwright/test";
import { isPhone, longPress, openApp, reset, swipe } from "./helpers";
// What you can choose about marking things read: the swipe actions, "Mark everything above
// as read", and marking read as you scroll.

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await reset(page);
  await page.close();
});
test.afterAll(async ({ browser }) => {
  // Leave the data as it was found: other files expect everything unread.
  const page = await browser.newPage();
  await reset(page);
  await page.close();
});

async function article(page: Page, id: string) {
  const body = await (await page.request.get(`/api/articles/${id}`)).json();
  return body.article as { isRead: boolean; isSaved: boolean };
}

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await expect(page.getByText("Personalise").first()).toBeVisible();
}

async function closeSettings(page: Page, info: Parameters<typeof isPhone>[0]) {
  if (isPhone(info)) await page.goBack();
  else await page.keyboard.press("Escape");
  await expect(page.locator("[data-article-id]").first()).toBeVisible();
}

test("a swipe does what you chose (phones)", async ({ page }, info) => {
  test.skip(!isPhone(info), "a phone gesture");
  await openApp(page);
  await openSettings(page);
  await page.getByRole("switch", { name: /Swipe cards for Later and read/ }).click();
  await page
    .getByRole("radiogroup", { name: "Swipe right" })
    .getByRole("radio", { name: "Mark read" })
    .click();
  await expect(
    page.getByRole("radiogroup", { name: "Swipe right" }).getByRole("radio", { name: "Mark read" })
  ).toHaveAttribute("aria-checked", "true");
  await closeSettings(page, info);

  const card = page.locator("[data-article-id]").nth(1);
  const id = (await card.getAttribute("data-article-id"))!;
  await swipe(page, card, 220);
  await expect.poll(async () => (await article(page, id)).isRead).toBe(true);
  expect((await article(page, id)).isSaved).toBe(false);
});

test("Mark everything above as read, from a card's menu", async ({ page }, info) => {
  await openApp(page);
  const cards = page.locator("[data-article-id]");
  const ids = [
    await cards.nth(0).getAttribute("data-article-id"),
    await cards.nth(1).getAttribute("data-article-id"),
    await cards.nth(2).getAttribute("data-article-id"),
  ] as string[];
  const third = cards.nth(2);
  if (isPhone(info)) {
    await longPress(page, third);
    await page
      .getByRole("dialog")
      .last()
      .getByRole("button", { name: /above as read/ })
      .click();
  } else {
    await third.click({ button: "right" });
    await page.getByRole("menuitem", { name: /above as read/ }).click();
  }
  await expect(page.getByText(/\d+ marked read/).first()).toBeVisible();
  await expect.poll(async () => (await article(page, ids[0])).isRead).toBe(true);
  expect((await article(page, ids[1])).isRead).toBe(true);
  expect((await article(page, ids[2])).isRead).toBe(false);
});

test("Mark read as you scroll marks what went past, with Undo", async ({ page }, info) => {
  await reset(page);
  await openApp(page);
  const first = (await page.locator("[data-article-id]").first().getAttribute("data-article-id"))!;
  await openSettings(page);
  await page.getByRole("switch", { name: /Mark read as you scroll/ }).click();
  await closeSettings(page, info);

  const list = page.locator("[data-article-id]").first();
  const box = (await list.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 60);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(150);
  }
  await expect(page.getByText(/marked read as you scrolled/)).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => (await article(page, first)).isRead).toBe(true);

  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect.poll(async () => (await article(page, first)).isRead).toBe(false);
});
