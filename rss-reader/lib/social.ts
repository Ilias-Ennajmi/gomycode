// Bluesky and Mastodon accounts, followed like any other source: both publish a plain RSS
// feed for every public account. Posts have no title and no article behind them, so the feed
// parser titles them from their text (postTitle) and the reader doesn't go looking for a
// fuller page (isSocialPost).

const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

export interface SocialAccount {
  network: "bluesky" | "mastodon";
  /** alice.bsky.social (or a did:…), or @alice@example.social. */
  handle: string;
  feedUrl: string;
}

function bluesky(handle: string): SocialAccount {
  const name = handle.startsWith("did:") ? handle : handle.toLowerCase();
  return { network: "bluesky", handle: name, feedUrl: `https://bsky.app/profile/${name}/rss` };
}

function mastodon(user: string, host: string): SocialAccount {
  const server = host.toLowerCase();
  return {
    network: "mastodon",
    handle: `@${user}@${server}`,
    feedUrl: `https://${server}/@${user}.rss`,
  };
}

/**
 * An account from what people type or paste: "@alice@example.social", "alice.bsky.social",
 * "@alice.com" (a Bluesky handle can be any domain), or a bsky.app profile link. A bare
 * domain is a website, and a /@name link could be several services: neither is claimed here.
 */
export function socialAccount(input: string): SocialAccount | null {
  const text = input.trim();
  const fedi = text.match(/^@?([\w.-]+)@([a-z0-9.-]+)$/i);
  if (fedi && text.startsWith("@") && HOST.test(fedi[2])) return mastodon(fedi[1], fedi[2]);
  const at = text.match(/^@([a-z0-9.-]+)$/i)?.[1];
  if (at && HOST.test(at)) return bluesky(at);
  const bare = text.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (/^[a-z0-9-]+\.bsky\.social$/i.test(bare)) return bluesky(bare);
  const profile = bare.match(/^(?:www\.)?bsky\.app\/profile\/([^/?#]+)/i)?.[1];
  if (profile) {
    const name = decodeURIComponent(profile);
    if (/^did:[a-z]+:[\w.:-]+$/i.test(name) || HOST.test(name)) return bluesky(name);
  }
  return null;
}

/** https://example.social/@alice: Mastodon and its cousins serve the feed at …/@alice.rss. */
export function mastodonProfileFeed(url: string): string | null {
  const match = url.match(/^(https?:\/\/[^/]+)\/@([\w.-]+)\/?(?:[?#].*)?$/i);
  // Medium, YouTube and others use /@name too and have feeds (or none) of their own.
  if (!match || /(^|\.|\/\/)(medium|youtube|tiktok|threads|instagram)\.(com|net)$/i.test(match[1]))
    return null;
  return `${match[1]}/@${match[2]}.rss`;
}

/** A post rather than an article: there is no fuller page to fetch. */
export function isSocialPost(link: string) {
  return (
    /^https:\/\/bsky\.app\/profile\/[^/]+\/post\//.test(link) ||
    /^https?:\/\/[^/]+\/@[\w.-]+(?:@[\w.-]+)?\/\d{8,}$/.test(link) ||
    /^https?:\/\/[^/]+\/users\/[\w.-]+\/statuses\/\d+$/.test(link)
  );
}

/** A headline for something that has none: its first sentence or line, cut at a word. */
export function postTitle(text: string | null | undefined, max = 110) {
  const first = (text ?? "").trim().split(/\n/)[0]?.replace(/\s+/g, " ").trim() ?? "";
  if (first.length <= max) return first;
  const sentence = first.slice(0, max + 1).match(/^(.{30,}?[.!?…])\s/)?.[1];
  if (sentence) return sentence;
  const cut = first.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 25)).replace(/[\s,;:–-]+$/, "")}…`;
}

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Bluesky's feed sends plain text: paragraphs and working links, like the post itself. */
export function postHtml(text: string) {
  return text
    .trim()
    .split(/\n{2,}/)
    .map(
      (part) =>
        `<p>${escape(part)
          .replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (url) => `<a href="${url}">${url}</a>`)
          .replace(/\n/g, "<br>")}</p>`
    )
    .join("");
}

/** Bluesky's feed has no picture of the account; its public API does. Optional. */
export async function blueskyAvatar(handle: string): Promise<string | undefined> {
  try {
    const res = await fetch(
      `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(handle)}`,
      { signal: AbortSignal.timeout(6_000) }
    );
    if (!res.ok) return undefined;
    const { avatar } = (await res.json()) as { avatar?: unknown };
    return typeof avatar === "string" ? avatar : undefined;
  } catch {
    return undefined;
  }
}
