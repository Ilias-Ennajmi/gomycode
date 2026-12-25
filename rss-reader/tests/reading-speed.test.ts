import { test } from "node:test";
import assert from "node:assert/strict";
import { learnedSpeed, minutesToRead, speedFrom, speedSample } from "@/lib/reading-speed";

test("speed is learned from the middle of enough samples, odd ones ignored", () => {
  assert.equal(learnedSpeed([300, 310, 290]), null);
  assert.equal(learnedSpeed([300, 310, 290, 305, 580]), 310);
  assert.equal(learnedSpeed([300, 310, 290, 305, 9000]), null);
  assert.equal(speedFrom("auto", []), 220);
  assert.equal(speedFrom(160, [300, 300, 300, 300, 300]), 160);
});

test("a sitting counts only when it was really reading", () => {
  assert.equal(speedSample({ words: 1000, percent: 100, seconds: 240 }), 250);
  assert.equal(speedSample({ words: 1000, percent: 50, seconds: 120 }), 250);
  // A glance, a skim to the end, an article left open, a short note.
  assert.equal(speedSample({ words: 1000, percent: 20, seconds: 60 }), null);
  assert.equal(speedSample({ words: 3000, percent: 100, seconds: 30 }), null);
  assert.equal(speedSample({ words: 1000, percent: 100, seconds: 3600 }), null);
  assert.equal(speedSample({ words: 100, percent: 100, seconds: 30 }), null);
});

test("minutes follow the speed, also for lists saved before words were sent", () => {
  assert.equal(minutesToRead({ words: 1600 }, 160), 10);
  assert.equal(minutesToRead({ words: 1600 }, 320), 5);
  assert.equal(minutesToRead({ readingMinutes: 4 }, 220), 4);
  assert.equal(minutesToRead({ words: 0 }, 220), 1);
});
