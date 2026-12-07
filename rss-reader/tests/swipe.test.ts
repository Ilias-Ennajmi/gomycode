import { test } from "node:test";
import assert from "node:assert/strict";
import { swipePlan } from "@/lib/swipe";
import { scrolledPast, unreadAbove } from "@/lib/scroll-read";

const all = { save: true, read: true, archive: true };

test("swipe: save and read follow the article's state", () => {
  const a = { isSaved: false, isRead: false };
  assert.deepEqual(swipePlan("save", a, all), { kind: "save", label: "Read later" });
  assert.deepEqual(swipePlan("save", { ...a, isSaved: true }, all), {
    kind: "save",
    label: "Remove from Later",
  });
  assert.equal(swipePlan("read", a, all)?.label, "Mark read");
  assert.equal(swipePlan("read", { ...a, isRead: true }, all)?.label, "Mark unread");
});

test("swipe: archive is for Later items, and falls back to read elsewhere", () => {
  assert.equal(swipePlan("archive", { isSaved: true, isRead: false }, all)?.kind, "archive");
  assert.equal(
    swipePlan("archive", { isSaved: true, isRead: false, archivedAt: "2026-01-01" }, all)?.label,
    "Move back to Later"
  );
  assert.equal(swipePlan("archive", { isSaved: false, isRead: false }, all)?.kind, "read");
});

test("swipe: off, and sides without a handler, do nothing", () => {
  const a = { isSaved: false, isRead: false };
  assert.equal(swipePlan("off", a, all), null);
  assert.equal(swipePlan("read", a, { ...all, read: false }), null);
  assert.equal(swipePlan("save", a, { ...all, save: false }), null);
});

test("scroll: only unread cards fully above the top, and each only once", () => {
  const cards = [
    { id: "a", bottom: -200, isRead: false },
    { id: "b", bottom: -100, isRead: true },
    { id: "c", bottom: -20, isRead: false },
    { id: "d", bottom: 300, isRead: false },
  ];
  assert.deepEqual(scrolledPast(cards, 0, 40, new Set()), ["a"]);
  assert.deepEqual(scrolledPast(cards, 0, 10, new Set()), ["a", "c"]);
  assert.deepEqual(scrolledPast(cards, 0, 10, new Set(["a"])), ["c"]);
});

test("above: the unread ones before an article, not itself", () => {
  const list = [
    { id: "1", isRead: false },
    { id: "2", isRead: true },
    { id: "3", isRead: false },
    { id: "4", isRead: false },
  ];
  assert.deepEqual(unreadAbove(list, 3), ["1", "3"]);
  assert.deepEqual(unreadAbove(list, 0), []);
});
