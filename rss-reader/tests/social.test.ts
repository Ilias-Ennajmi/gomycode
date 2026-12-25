import { test } from "node:test";
import assert from "node:assert/strict";
import { needsFullArticle } from "@/lib/reader";
import {
  isSocialPost,
  mastodonProfileFeed,
  postHtml,
  postTitle,
  socialAccount,
} from "@/lib/social";
import type { ArticleSummary } from "@/lib/types";

test("handles and profile links become feeds", () => {
  const feed = (text: string) => socialAccount(text)?.feedUrl ?? null;
  assert.equal(feed("@Gargron@mastodon.social"), "https://mastodon.social/@Gargron.rss");
  assert.equal(feed("jay.bsky.social"), "https://bsky.app/profile/jay.bsky.social/rss");
  assert.equal(feed("@bsky.app"), "https://bsky.app/profile/bsky.app/rss");
  assert.equal(
    feed("https://bsky.app/profile/did:plc:z72i7hdynmk6r22z27h6tvur"),
    "https://bsky.app/profile/did:plc:z72i7hdynmk6r22z27h6tvur/rss"
  );
  assert.equal(
    feed("https://bsky.app/profile/nytimes.com/post/3k"),
    "https://bsky.app/profile/nytimes.com/rss"
  );
});

test("sites, emails and words are not taken for accounts", () => {
  for (const text of [
    "example.com",
    "me@example.com",
    "https://example.com/a",
    "climate change",
    "@name",
    "bsky.app",
  ])
    assert.equal(socialAccount(text), null, text);
  assert.equal(mastodonProfileFeed("https://hachyderm.io/@nova"), "https://hachyderm.io/@nova.rss");
  assert.equal(mastodonProfileFeed("https://medium.com/@writer"), null);
  assert.equal(mastodonProfileFeed("https://www.youtube.com/@channel"), null);
  assert.equal(mastodonProfileFeed("https://example.com/blog"), null);
});

test("a post gets a headline from its own words", () => {
  assert.equal(postTitle("Short and sweet"), "Short and sweet");
  assert.equal(postTitle("First line\nand more"), "First line");
  const long =
    "This is the first sentence, long enough to stand alone. " +
    "Then a lot more follows ".repeat(8);
  assert.equal(postTitle(long), "This is the first sentence, long enough to stand alone.");
  const run = postTitle("word ".repeat(60));
  assert.ok(run.length <= 111 && run.endsWith("word…"));
  assert.equal(postTitle(""), "");
});

test("plain posts keep their lines and links, and can't inject markup", () => {
  assert.equal(
    postHtml("Hi <b>\nsee https://x.org/a?b=1&c=2.\n\nBye"),
    '<p>Hi &lt;b&gt;<br>see <a href="https://x.org/a?b=1&amp;c=2">https://x.org/a?b=1&amp;c=2</a>.</p><p>Bye</p>'
  );
});

test("a post is never sent looking for a fuller page", () => {
  assert.equal(isSocialPost("https://bsky.app/profile/a.com/post/3kabc"), true);
  assert.equal(isSocialPost("https://mastodon.social/@a/113000000000000001"), true);
  assert.equal(isSocialPost("https://medium.com/@a/a-story-1f2e3d"), false);
  const post = (link: string) =>
    ({
      link,
      isVideo: false,
      content: "Short.",
      summary: null,
      feed: { type: "rss" },
    }) as unknown as ArticleSummary;
  assert.equal(needsFullArticle(post("https://bsky.app/profile/a.com/post/3kabc")), false);
  assert.equal(needsFullArticle(post("https://example.com/story")), true);
});
