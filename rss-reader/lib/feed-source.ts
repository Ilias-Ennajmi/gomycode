import type { FeedType } from "@prisma/client";
import { discoverFeedUrl, isFeed } from "@/lib/rss";
import { blueskyAvatar, mastodonProfileFeed, socialAccount } from "@/lib/social";
import { isYouTubeFeedUrl, isYouTubeUrl, resolveYouTubeChannel } from "@/lib/youtube";
import { applePodcastId, resolveApplePodcast } from "@/lib/podcast";

export interface ResolvedSource {
  feedUrl: string;
  type: FeedType;
  faviconUrl?: string;
}

/** Accepts "example.com/blog" as well as full URLs. */
export function normalizeInputUrl(input: string): string {
  const trimmed = input.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

// Newsletter platforms that publish every issue as RSS.
const NEWSLETTER_HOSTS =
  /(^|\.)(substack\.com|beehiiv\.com|buttondown\.(email|com)|ghost\.io|kit\.com|convertkit\.com|mailchimp\.com|revue\.co)$/i;

export function isNewsletterUrl(url: string): boolean {
  try {
    return NEWSLETTER_HOSTS.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function feedTypeForUrl(feedUrl: string): FeedType {
  if (isYouTubeFeedUrl(feedUrl)) return "youtube";
  return isNewsletterUrl(feedUrl) ? "newsletter" : "rss";
}

/** Resolves a pasted URL (site, feed, or YouTube channel/video) to a feed. */
export async function resolveSource(input: string): Promise<ResolvedSource> {
  // Bluesky and Mastodon accounts, by handle or link.
  const account = socialAccount(input);
  if (account) {
    const faviconUrl =
      account.network === "bluesky" ? await blueskyAvatar(account.handle) : undefined;
    return { feedUrl: account.feedUrl, type: "rss", faviconUrl };
  }

  const url = normalizeInputUrl(input);

  if (isYouTubeUrl(url)) {
    const { feedUrl, avatarUrl } = await resolveYouTubeChannel(url);
    return { feedUrl, type: "youtube", faviconUrl: avatarUrl };
  }

  // An Apple Podcasts link: Apple's directory knows the show's RSS feed.
  if (applePodcastId(url)) {
    const show = await resolveApplePodcast(url);
    if (show) return { feedUrl: show.feedUrl, type: "podcast", faviconUrl: show.artworkUrl };
  }

  const profileFeed = mastodonProfileFeed(url);
  if (profileFeed && (await isFeed(profileFeed))) return { feedUrl: profileFeed, type: "rss" };

  const feedUrl = await discoverFeedUrl(url);
  return { feedUrl, type: feedTypeForUrl(feedUrl) };
}
