export type FeedType = "rss" | "youtube" | "newsletter" | "podcast" | "manual";

export interface FeedSummary {
  id: string;
  type: FeedType;
  muted: boolean;
  title: string;
  url: string;
  siteUrl: string | null;
  description: string | null;
  faviconUrl: string | null;
  coverUrl: string | null;
  categoryId: string | null;
  language: string | null;
  /** The News section this source feeds, or null when it isn't a News source. */
  newsDesk: string | null;
  region: string | null;
  /** Newsletters: "substack", "beehiiv", "ghost", "buttondown" or "email". */
  platform: string | null;
  /** Email newsletters: the address to sign up with. */
  email: string | null;
  lastFetched: string | null;
  errorCount: number;
  unreadCount: number;
  /** Date of the newest article, or null before the first one. */
  lastPublished: string | null;
  createdAt: string;
  /** Per-source settings (see SourceHeader). */
  inForYou: boolean;
  fullPage: boolean;
}

export interface CategoryFeedSummary {
  id: string;
  type: FeedType;
  muted: boolean;
  title: string;
  url: string;
  faviconUrl: string | null;
  errorCount: number;
  unreadCount: number;
}

export interface CategorySummary {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  order: number;
  feeds: CategoryFeedSummary[];
  unreadCount: number;
}

export interface ArticleFeedRef {
  id: string;
  title: string;
  faviconUrl: string | null;
  categoryId: string | null;
  type?: FeedType;
  /** Newsletters: "substack", "beehiiv", "ghost", "buttondown" or "email". */
  platform?: string | null;
  /** The source's setting: always read the full page, not the feed's text. */
  fullPage?: boolean;
}

export interface ArticleSummary {
  id: string;
  feedId: string;
  feed: ArticleFeedRef;
  title: string;
  /** A video's own title, when DeArrow's plain one is shown instead (lib/dearrow.ts). */
  originalTitle?: string | null;
  link: string;
  summary: string | null;
  content: string | null;
  imageUrl: string | null;
  author: string | null;
  publishedAt: string;
  isRead: boolean;
  isSaved: boolean;
  isVideo: boolean;
  boosted?: boolean;
  /** For You: why it's here ("Covered by 4 sources", "You read X often"). */
  reason?: string | null;
  isPromo?: boolean;
  archivedAt?: string | null;
  readProgress?: number;
  aiSummary?: string | null;
  topicId?: string | null;
  /** Hidden from lists until then; comes back to the top of Later. */
  snoozedUntil?: string | null;
  /** From the full article when it's been fetched, else the feed's text. */
  readingMinutes?: number;
  /** Words in it, for minutes at this reader's own speed. */
  words?: number;
  highlightCount?: number;
  /** Videos: length (null until the channel is scanned, and for Shorts). */
  durationSeconds?: number | null;
  isShort?: boolean;
  liveStatus?: "live" | "upcoming" | null;
  /** Videos and episodes: where playback stopped. */
  watchedSeconds?: number | null;
  /** When an alert rule matched it. */
  alertedAt?: string | null;
  /** Podcast episodes: the audio file. */
  audioUrl?: string | null;
  audioType?: string | null;
  /** Present in For You when other sources cover the same story. */
  topic?: {
    id: string;
    sources: string[];
    related: ArticleSummary[];
  };
  readAt: string | null;
  savedAt: string | null;
  createdAt: string;
}

export interface FilterRuleSummary {
  id: string;
  action: "hide" | "boost" | "alert" | "save";
  match: "keyword" | "feed";
  value: string;
}

export type LaterTab = "queue" | "snoozed" | "archive" | "highlights" | "collections";

export type HighlightColor = "yellow" | "green" | "blue" | "pink";

export interface HighlightSummary {
  id: string;
  articleId: string;
  text: string;
  note: string | null;
  color: HighlightColor;
  prefix: string;
  suffix: string;
  /** Lowercase labels. */
  tags?: string[];
  /** "text" (a passage) or "snip" (a moment of an episode). */
  kind?: "text" | "snip";
  /** Snips: Gemini's title for the moment. */
  title?: string | null;
  startSeconds?: number | null;
  endSeconds?: number | null;
  createdAt: string;
  updatedAt: string;
  /** Included in the Highlights list, not when loading one article's highlights. */
  article?: {
    id: string;
    title: string;
    link: string;
    author: string | null;
    feed: { id: string; title: string; faviconUrl: string | null };
  };
}

/** Newsletters sub-tabs: web newsletters (Substack and similar) or ones received by email. */
export type NewsletterKind = "web" | "email";
/** YouTube tab: regular videos, Shorts, or both. */
export type VideoKind = "long" | "short" | "all";
/** Under 10 minutes, 10 to 30, over 30. */
export type VideoLength = "short" | "medium" | "long";
/** Podcasts tab: every new episode, or the ones started and not finished. */
export type PodcastKind = "latest" | "progress";

export interface Chapter {
  t: number;
  title: string;
}
export interface TimedText {
  t: number;
  text: string;
}
export interface VideoExtras {
  chapters: Chapter[];
  keyMoments: TimedText[];
  transcript: TimedText[];
  /** "pending" while Gemini hasn't made the summary and transcript yet. */
  ai: "done" | "pending" | "unavailable";
  upNext: ArticleSummary | null;
}

/** Where a search looks. */
export type SearchScope =
  "all" | "news" | "rss" | "youtube" | "newsletter" | "podcast" | "later" | "highlights";
export type SearchSince = "any" | "day" | "week" | "month";
export type ArticleFilter = "all" | "unread" | "saved";
export type ArticleSort = "newest" | "oldest";

export interface ArticleListParams {
  view?: "foryou";
  /** With `search`: by meaning (embeddings) instead of the words. */
  meaning?: boolean;
  /** News sources: "all" or one section id. */
  news?: string;
  source?: FeedType;
  later?: LaterTab;
  feedId?: string;
  categoryId?: string;
  /** One collection's articles. */
  collectionId?: string;
  saved?: boolean;
  today?: boolean;
  unread?: boolean;
  search?: string;
  sort?: ArticleSort;
  newsletter?: NewsletterKind;
  since?: SearchSince;
  /** Only articles with highlights. */
  highlighted?: boolean;
  video?: Exclude<VideoKind, "all">;
  length?: VideoLength;
  /** Only episodes started and not finished. */
  inProgress?: boolean;
  /** Only articles an alert rule matched. */
  alerts?: boolean;
}
