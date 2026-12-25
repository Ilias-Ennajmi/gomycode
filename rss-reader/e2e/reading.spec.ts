import { expect, test } from "@playwright/test";
import { openApp, reset } from "./helpers";
// Reading speed, pictures at their shown size, and social accounts as sources.

const FIXTURES = process.env.FIXTURES_URL!;

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await reset(page);
  await page.close();
});

test("the minutes on cards follow the reading speed in Settings", async ({ page }) => {
  await openApp(page);
  const card = page.locator("[data-article-id]").filter({ hasText: "onboarding flow" }).first();
  const minutes = async () => Number((await card.innerText()).match(/(\d+)\s+min/)?.[1]);
  const usual = await minutes();
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  const speeds = page.getByRole("radiogroup", { name: "Reading speed" });
  await expect(speeds.getByRole("radio", { name: "Automatic" })).toHaveAttribute(
    "aria-checked",
    "true"
  );
  await speeds.getByRole("radio", { name: "Calm" }).click();
  await expect(page.getByText("160 words a minute")).toBeVisible();
  await page.goto("/reader");
  await expect(card).toBeVisible();
  await expect.poll(minutes).toBeGreaterThan(usual);
});

test("pictures come shrunk, and an unreadable one falls back to the original", async ({ page }) => {
  await openApp(page);
  const original = `${FIXTURES}/photo.jpg`;
  const full = (await (await page.request.get(original)).body()).length;
  const small = await page.request.get(`/api/image?w=320&url=${encodeURIComponent(original)}`);
  expect(small.ok()).toBe(true);
  expect(small.headers()["content-type"]).toBe("image/webp");
  expect(small.headers()["cache-control"]).toContain("immutable");
  expect((await small.body()).length).toBeLessThan(full / 20);

  const missing = await page.request.get(
    `/api/image?w=320&url=${encodeURIComponent(`${FIXTURES}/nothing.jpg`)}`,
    { maxRedirects: 0 }
  );
  expect(missing.status()).toBe(302);
  expect(missing.headers().location).toBe(`${FIXTURES}/nothing.jpg`);
  for (const bad of ["w=321&url=https://x.org/a.jpg", "w=320&url=file:///etc/passwd", "w=320"])
    expect((await page.request.get(`/api/image?${bad}`)).status()).toBe(400);
});

test("pictures need the password too", async ({ browser }) => {
  const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const res = await stranger.request.get(
    `/api/image?w=320&url=${encodeURIComponent(`${FIXTURES}/photo.jpg`)}`
  );
  expect(res.status()).toBe(401);
  await stranger.close();
});

test("a Mastodon-style profile is followed, and its posts have headlines", async ({ page }) => {
  await openApp(page);
  const res = await page.request.post("/api/discover/follow", {
    data: { items: [{ url: `${FIXTURES}/@alice` }] },
  });
  expect(res.ok(), await res.text()).toBe(true);
  const { articles } = await (await page.request.get("/api/articles?search=Marrakesh")).json();
  expect(articles[0].title).toBe(
    "The night train to Marrakesh is back. Twelve hours, one very good mint tea."
  );
});
