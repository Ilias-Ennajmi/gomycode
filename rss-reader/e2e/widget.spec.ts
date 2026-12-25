import { expect, test } from "@playwright/test";
import { openApp, reset } from "./helpers";
// The website's half of the Android widget: its key, what the key opens, and its setting.

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await reset(page);
  await page.close();
});

test("the widget's key opens the widget and nothing else, until it's removed", async ({
  page,
  browser,
}) => {
  const { key } = await (await page.request.post("/api/widget/key")).json();
  expect(key).toMatch(/^rw_[A-Za-z0-9_-]{43}$/);

  // The widget: no cookies, only its key.
  const widget = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const ask = (path: string, given = key, method = "GET") =>
    widget.request.fetch(path, { method, headers: { Authorization: `Bearer ${given}` } });

  const res = await ask("/api/widget");
  expect(res.ok()).toBe(true);
  const data = await res.json();
  expect(Object.keys(data).sort()).toEqual(["later", "stories"]);
  expect(data.stories).toHaveLength(3);
  expect(Object.keys(data.stories[0]).sort()).toEqual(["id", "source", "title"]);
  expect(data.later).toBeGreaterThan(0);

  expect((await ask("/api/articles")).status()).toBe(401);
  expect((await ask("/api/widget/key", key, "POST")).status()).toBe(401);
  expect((await ask("/api/widget", `rw_${"A".repeat(43)}`)).status()).toBe(401);
  expect((await widget.request.get("/api/widget")).status()).toBe(401);

  // A new key replaces the old one; removing it closes the door.
  const next = (await (await page.request.post("/api/widget/key")).json()).key;
  expect((await ask("/api/widget")).status()).toBe(401);
  expect((await ask("/api/widget", next)).ok()).toBe(true);
  await page.request.delete("/api/widget/key");
  expect((await ask("/api/widget", next)).status()).toBe(401);
  await widget.close();
});

test("the setting shows only in an app that has the widget", async ({ page }) => {
  const settings = async (version: string | null) => {
    await page.goto("/reader");
    await page.evaluate((v) => {
      if (v) localStorage.setItem("android-app-version", v);
      else localStorage.removeItem("android-app-version");
    }, version);
    await openApp(page);
    await page.getByRole("button", { name: "Settings", exact: true }).first().click();
    await expect(page.getByRole("searchbox", { name: "Search settings" })).toBeVisible();
  };
  await settings(null);
  await expect(page.getByText("Home-screen widget")).toHaveCount(0);
  await settings("1.2.0");
  await expect(page.getByText("Home-screen widget")).toHaveCount(0);
  await settings("1.3.0");
  await expect(page.getByText("Home-screen widget")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeVisible();
});
