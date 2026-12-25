import { expect, test } from "@playwright/test";
import { isPhone, openApp, reset } from "./helpers";
// A guard on how much the app asks for when it opens. These numbers were measured, and they
// only ever go up by accident: a dialog that fetches while closed, a new hook that loads on
// every start. When one of these fails, load the new thing when it is first needed instead.

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await reset(page);
  await page.close();
});

test("opening the app asks for what the first screen needs, and no more", async ({ page }) => {
  const api: string[] = [];
  const fonts: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    // Pictures come through /api/image, one per card on screen: not data calls.
    if (url.pathname.startsWith("/api/") && url.pathname !== "/api/image") api.push(url.pathname);
    if (request.resourceType() === "font") fonts.push(url.pathname);
  });
  await openApp(page);
  // Everything that starts on its own has had time to start.
  await page.waitForTimeout(4000);

  // Not until their screens are opened: Discover's catalogue (62 kB), the News front page,
  // the sources list's quiet-source check.
  for (const late of ["/api/discover/catalog", "/api/news", "/api/feeds/unused"]) {
    expect(api, `${late} should wait until it is needed`).not.toContain(late);
  }
  // 10 at the time of writing; a little room, not a free-for-all.
  expect(api.length).toBeLessThanOrEqual(13);
  // Each of the lists' own data is asked for once.
  expect(api.filter((path) => path === "/api/feeds").length).toBeLessThanOrEqual(2);
  // The app's font is Inter (woff2); an old .woff here means an unused font is preloaded again.
  expect(fonts.filter((path) => path.endsWith(".woff"))).toEqual([]);
});

test("the first screen's JavaScript stays within its budget", async ({ page }) => {
  test.skip(!process.env.CI, "sizes only mean something in a production build");
  await openApp(page);
  await page.waitForTimeout(2000);
  const kilobytes = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((entry) => new URL(entry.name).pathname.endsWith(".js"))
      .reduce((sum, entry) => sum + (entry as PerformanceResourceTiming).encodedBodySize / 1024, 0)
  );
  expect(kilobytes).toBeGreaterThan(50);
  // 350 when this was written (Next 16 no longer prints sizes after a build).
  expect(kilobytes).toBeLessThan(380);
});

test("Discover loads its catalogue when it is opened", async ({ page }) => {
  await openApp(page);
  const catalogue = page.waitForResponse((r) => r.url().includes("/api/discover/catalog"));
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await page.getByRole("menuitem", { name: /Browse, search, or follow a topic/ }).click();
  expect((await catalogue).ok()).toBe(true);
  await expect(page.getByRole("dialog").first()).toBeVisible();
});

test("a tap on read changes the card at once, before the server answers", async ({
  page,
}, info) => {
  test.skip(isPhone(info), "the right-click menu; a phone uses the long-press sheet");
  await openApp(page);
  // The server takes its time; the card must not.
  await page.route("**/api/articles/*", async (route) => {
    if (route.request().method() === "PATCH") await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  const card = page.locator("[data-article-id]").first();
  const unread = card.getByRole("img", { name: "Unread" });
  await expect(unread).toBeVisible();
  await card.click({ button: "right" });
  await page.getByRole("menuitem", { name: /Mark as read/ }).click();
  await expect(unread).toHaveCount(0, { timeout: 800 });
});

test("the sources list still says when each source last published", async ({ page }) => {
  await openApp(page);
  const { feeds } = await (await page.request.get("/api/feeds")).json();
  const withArticles = feeds.filter((f: { unreadCount: number }) => f.unreadCount > 0);
  expect(withArticles.length).toBeGreaterThan(0);
  for (const feed of withArticles) expect(feed.lastPublished).toBeTruthy();
});
