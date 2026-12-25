import { test } from "node:test";
import assert from "node:assert/strict";
import { AiError } from "@/lib/ai";
import { cleanHtml } from "@/lib/clean-html";
import { topicChanges } from "@/lib/enrich";
import { MAX_DEPTH, MAX_HTML, nestingDepth, parseable, readHtml } from "@/lib/html-limits";
import { isBlockedVideo } from "@/lib/video-ai";

test("a video Google refuses is told apart from a key problem and a busy server", () => {
  const refused =
    'Gemini generateContent failed (403): { "message": "The caller does not have permission" }';
  assert.equal(isBlockedVideo(new AiError(refused, 403)), true);
  assert.equal(
    isBlockedVideo(
      new AiError(
        "Gemini generateContent failed (403): Method doesn't allow unregistered callers",
        403
      )
    ),
    false
  );
  assert.equal(
    isBlockedVideo(new AiError("Gemini generateContent failed (400): API key not valid", 400)),
    false
  );
  assert.equal(isBlockedVideo(new AiError("overloaded", 503)), false);
  assert.equal(isBlockedVideo(new Error("The caller does not have permission")), false);
});

test("nesting is counted properly, and open <p>/<li> tags don't count", () => {
  assert.equal(nestingDepth("<div><div><b>x</b></div><div></div></div>"), 3);
  assert.equal(nestingDepth("<p>one<p>two<li>three<br><img>".repeat(5000)), 0);
});

test("ordinary articles are parsed as they are", () => {
  const html = '<p>Hello <a href="https://x.org">there</a></p>';
  assert.equal(parseable(html), html);
  assert.equal(cleanHtml(html), html);
});

test("an absurdly nested or oversized document becomes plain text, quickly", () => {
  const started = performance.now();
  const deep = "<div>".repeat(200_000) + "the words" + "</div>".repeat(200_000);
  assert.ok(nestingDepth(deep) > MAX_DEPTH);
  assert.equal(cleanHtml(deep), "<p>the words</p>");
  // Unclosed brackets are the classic trap for a tag-stripping pattern.
  cleanHtml("<div>".repeat(2_000) + "<".repeat(500_000));
  assert.ok(parseable("a ".repeat(MAX_HTML)).length <= 200_010);
  assert.ok(performance.now() - started < 3_000);
});

test("a page is read only up to the limit", async () => {
  assert.equal(await readHtml(new Response("<p>é</p>")), "<p>é</p>");
  let sent = 0;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += 1;
      controller.enqueue(new Uint8Array(500_000).fill(97));
    },
  });
  assert.equal(await readHtml(new Response(endless)), null);
  assert.ok(sent < 20);
});

test("stories that didn't change keep their topic", () => {
  const a = { id: "a" },
    b = { id: "b" },
    c = { id: "c" },
    d = { id: "d" };
  const current = [
    { id: "t1", articles: [b, a] },
    { id: "t2", articles: [c] },
    { id: "t3", articles: [a, b] },
  ];
  const { stale, fresh } = topicChanges(current, [
    [a, b],
    [c, d],
  ]);
  assert.deepEqual(stale, ["t2", "t3"]);
  assert.deepEqual(fresh, [[c, d]]);
  assert.deepEqual(topicChanges([{ id: "t1", articles: [a, b] }], [[b, a]]), {
    stale: [],
    fresh: [],
  });
});
