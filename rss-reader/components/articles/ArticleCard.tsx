"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  AlarmClock,
  Archive,
  ArrowDownToLine,
  ArrowUpToLine,
  Bookmark,
  Check,
  BookOpen,
  Eye,
  EyeOff,
  Info,
  ExternalLink,
  FolderPlus,
  Highlighter,
  ListEnd,
  ListStart,
  Play,
  Share,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { cn, formatRelativeTime, getFaviconFallbackColor, stripHtml } from "@/lib/utils";
import { cacheArticleForOffline } from "@/components/layout/OfflineSupport";
import { useT, tr } from "@/lib/i18n";
import { FeedFavicon } from "@/components/shared/FeedFavicon";
import { Highlight } from "@/components/shared/Highlight";
import type { ArticleSummary } from "@/lib/types";
import { haptic } from "@/lib/native";
import { cardSwipeActions, swipeChoices } from "@/lib/hooks/usePersonal";
import { swipePlan } from "@/lib/swipe";
import { isSnoozed } from "@/components/articles/SnoozeMenu";
import { formatSnooze } from "@/lib/snooze";
import { durationLabel } from "@/lib/hooks/useVideo";
import { PlayEpisodeButton } from "@/components/audio/EpisodePlayer";
import { episodeOf, useAudio } from "@/components/audio/AudioProvider";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { shareLink } from "@/lib/share";
import { ActionSheet } from "@/components/ui/sheet";
import { CollectionPicker } from "@/components/collections/CollectionPicker";
import { preload } from "swr";
import { needsFullArticle } from "@/lib/reader";
import { requestSourceSheet } from "@/lib/app-events";
import {
  CardActions,
  RelatedCoverage,
  VideoBadge,
  QuickLook,
} from "@/components/articles/card/CardParts";
import { minutesToRead, useReadingSpeed } from "@/lib/reading-speed";
import { picture } from "@/lib/picture";

interface ArticleCardProps {
  article: ArticleSummary;
  active: boolean;
  searchQuery?: string;
  onClick: () => void;
  onToggleSave: () => void;
  onSelectRelated?: (article: ArticleSummary) => void;
  /** Shown for Read Later items: archive (or restore) without opening. */
  onArchive?: () => void;
  /** Swipe left on phones. */
  onToggleRead?: () => void;
  /** Card menu: mark every unread article above this one read. */
  onMarkAboveRead?: () => void;
  /** Long-press menu: hide everything from this source. */
  onMuteSource?: () => void;
  /** "cards": a big picture on top (News, YouTube); "list": a thumbnail on the side. */
  layout?: "list" | "cards";
  /** Magazine look: lead cards get a serif headline (with or without a picture). */
  editorial?: boolean;
  lead?: boolean;
  /** Milliseconds before the card rises in (the first few on a fresh list). */
  enterDelay?: number;
}

const SWIPE_TRIGGER = 80;
const SWIPE_MAX = 120;

/** Where an article came from: its feed, or the site's domain for saved links. */
export function articleSource(article: ArticleSummary) {
  if (article.feed.type !== "manual") {
    return { name: article.feed.title, faviconUrl: article.feed.faviconUrl };
  }
  const host = new URL(article.link).hostname.replace(/^www\./, "");
  return {
    name: host,
    faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`,
  };
}

export function ArticleCard({
  article,
  active,
  searchQuery,
  onClick,
  onToggleSave,
  onSelectRelated,
  onArchive,
  onToggleRead,
  onMarkAboveRead,
  onMuteSource,
  layout = "list",
  editorial = false,
  lead = false,
  enterDelay,
}: ArticleCardProps) {
  const [showRelated, setShowRelated] = React.useState(false);
  const { enqueue } = useAudio();
  // Phones: holding a card opens a sheet of actions (the right-click menu, as a sheet).
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [collectOpen, setCollectOpen] = React.useState(false);
  const hold = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelHold = () => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = null;
  };
  const [imageFailed, setImageFailed] = React.useState(false);
  const [imageLoaded, setImageLoaded] = React.useState(false);
  const summary = article.summary || stripHtml(article.content).slice(0, 200);
  const source = articleSource(article);
  const progress = article.readProgress ?? 0;
  const showImage = article.imageUrl && !imageFailed;
  const { t } = useT();
  const { wpm } = useReadingSpeed();
  // Without a picture, a card falls back to the list look.
  const big = layout === "cards" && Boolean(showImage);

  // Keep the open article visible in the list when the reader moves to the next one.
  const cardRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (active) cardRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  // Phones: swipe right for Later, left to toggle read. Vertical scrolling stays native
  // (touch-action: pan-y), so only sideways drags reach this.
  const [dx, setDx] = React.useState(0);
  const drag = React.useRef<{
    x: number;
    y: number;
    horizontal: boolean | null;
    dx: number;
  } | null>(null);
  const swiped = React.useRef(false);

  // The full page of an excerpt-only article starts loading when a finger or pointer lands on
  // the card, so it's usually there by the time the reader opens.
  const prefetched = React.useRef(false);
  function prefetchFull() {
    if (prefetched.current || !needsFullArticle(article)) return;
    prefetched.current = true;
    preload(`/api/articles/${article.id}/full`, (key: string) =>
      fetch(key).then((res) => res.json())
    );
  }

  // What each side of a swipe does, from Settings → Personalise (read when the finger moves,
  // so a change made a moment ago applies at once).
  function swipePlans() {
    const { swipeRight, swipeLeft } = swipeChoices();
    const has = { save: true, read: Boolean(onToggleRead), archive: Boolean(onArchive) };
    return {
      right: swipePlan(swipeRight, article, has),
      left: swipePlan(swipeLeft, article, has),
    };
  }
  function runSwipe(kind: "save" | "read" | "archive") {
    if (kind === "save") onToggleSave();
    else if (kind === "read") onToggleRead?.();
    else onArchive?.();
  }

  function onTouchStart(event: React.TouchEvent) {
    const t = event.touches[0];
    drag.current = { x: t.clientX, y: t.clientY, horizontal: null, dx: 0 };
    cancelHold();
    hold.current = setTimeout(() => {
      hold.current = null;
      drag.current = null;
      swiped.current = true;
      window.setTimeout(() => (swiped.current = false), 600);
      haptic("medium");
      setSheetOpen(true);
    }, 450);
  }
  function onTouchMove(event: React.TouchEvent) {
    const d = drag.current;
    if (!d) return;
    const t = event.touches[0];
    const mx = t.clientX - d.x;
    const my = t.clientY - d.y;
    if (d.horizontal === null && (Math.abs(mx) > 10 || Math.abs(my) > 10)) {
      // A sideways swipe is the card's only when cards are set to swipe for Later / read;
      // otherwise it moves between tabs.
      d.horizontal = Math.abs(mx) > Math.abs(my) * 1.3 && cardSwipeActions();
      cancelHold();
    }
    if (!d.horizontal) return;
    const plans = swipePlans();
    const limited = Math.min(plans.right ? Infinity : 0, Math.max(plans.left ? -Infinity : 0, mx));
    const next = Math.max(-SWIPE_MAX, Math.min(SWIPE_MAX, limited));
    // A tick when the swipe starts to count, like native list actions.
    if (Math.abs(next) >= SWIPE_TRIGGER !== Math.abs(d.dx) >= SWIPE_TRIGGER) haptic();
    d.dx = next;
    setDx(d.dx);
  }
  function onTouchEnd() {
    cancelHold();
    // Read from the ref: a quick flick can end before React re-renders with the new dx.
    const moved = drag.current?.dx ?? 0;
    drag.current = null;
    setDx(0);
    if (Math.abs(moved) < 12) return;
    swiped.current = true;
    // Only swallow the click that some browsers fire right after the swipe.
    window.setTimeout(() => (swiped.current = false), 400);
    const plans = swipePlans();
    if (moved >= SWIPE_TRIGGER && plans.right) {
      haptic("success");
      runSwipe(plans.right.kind);
    } else if (moved <= -SWIPE_TRIGGER && plans.left) runSwipe(plans.left.kind);
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={cardRef}
          data-article-id={article.id}
          // Cards far off screen aren't laid out or painted until they're near.
          className={cn(
            "relative overflow-hidden [contain-intrinsic-size:auto_128px] [content-visibility:auto]",
            enterDelay !== undefined && "animate-rise-in motion-reduce:animate-none"
          )}
          style={{
            touchAction: "pan-y",
            ...(enterDelay
              ? { animationDelay: `${enterDelay}ms`, animationFillMode: "backwards" }
              : {}),
          }}
          onPointerEnter={prefetchFull}
          onTouchStart={(event) => {
            prefetchFull();
            onTouchStart(event);
          }}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          {dx !== 0 &&
            (() => {
              const plan = dx > 0 ? swipePlans().right : swipePlans().left;
              if (!plan) return null;
              const armed = Math.abs(dx) >= SWIPE_TRIGGER;
              const Icon =
                plan.kind === "save" ? Bookmark : plan.kind === "archive" ? Archive : Check;
              return (
                <div
                  className={cn(
                    "absolute inset-0 flex items-center px-6 text-sm font-semibold text-white",
                    dx > 0 ? "justify-start" : "justify-end",
                    plan.kind === "save"
                      ? "bg-primary"
                      : plan.kind === "archive"
                        ? "bg-amber-600"
                        : "bg-emerald-600"
                  )}
                  aria-hidden
                >
                  <span className={cn("flex items-center gap-2", dx < 0 && "flex-row-reverse")}>
                    <Icon className={cn("h-5 w-5", armed && "fill-current")} />
                    {t(plan.label)}
                  </span>
                </div>
              );
            })()}
          <div
            onClick={() => {
              // A swipe ends with a click on some browsers; it shouldn't open the article.
              if (swiped.current) {
                swiped.current = false;
                return;
              }
              onClick();
            }}
            style={dx ? { transform: `translateX(${dx}px)` } : undefined}
            data-card-body
            className={cn(
              "group relative flex w-full cursor-pointer border-b border-border/60 bg-background px-4 py-[18px] text-left md:px-5",
              big ? "flex-col gap-3" : "gap-4",
              !dx && "transition-transform duration-300 ease-spring",
              active ? "bg-accent" : "hover:bg-accent/60"
            )}
          >
            {active && (
              <span className="absolute inset-y-0 left-0 w-[3px] bg-primary" aria-hidden />
            )}

            <div
              data-card-thumb={big ? undefined : ""}
              className={cn(
                "relative shrink-0",
                big
                  ? "aspect-video w-full"
                  : article.audioUrl && !article.isVideo
                    ? "mt-0.5 h-[84px] w-[84px] md:h-[88px] md:w-[88px]"
                    : "mt-0.5 h-[76px] w-[76px] md:h-20 md:w-20"
              )}
            >
              <div
                className={cn(
                  "flex items-center justify-center overflow-hidden bg-muted ring-1 ring-border/60",
                  // Pinned to the 16:9 box, or the picture's own height would stretch it.
                  big ? "absolute inset-0 rounded-xl" : "h-full w-full rounded-xl"
                )}
              >
                {showImage ? (
                  // The source's colour shows while the picture loads, then it fades in.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={picture(article.imageUrl!, big ? 1080 : 320)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    data-card-image
                    className={cn(
                      "dim-dark h-full w-full object-cover transition-opacity duration-300",
                      imageLoaded ? "opacity-100" : "opacity-0",
                      article.isRead && imageLoaded && "opacity-60"
                    )}
                    style={{ backgroundColor: getFaviconFallbackColor(source.name) }}
                    // A picture already in the cache can finish before React listens for
                    // "load": check it when the element arrives too.
                    ref={(img) => {
                      if (img?.complete && img.naturalWidth > 0) setImageLoaded(true);
                    }}
                    onLoad={() => setImageLoaded(true)}
                    onError={() => setImageFailed(true)}
                  />
                ) : (
                  <FeedFavicon title={source.name} faviconUrl={source.faviconUrl} size={26} />
                )}
                {article.isVideo && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span
                      className={cn(
                        "flex items-center justify-center rounded-full bg-black/65 text-white",
                        big ? "h-12 w-12" : "h-7 w-7"
                      )}
                    >
                      <Play
                        className={cn("ml-0.5 fill-current", big ? "h-5 w-5" : "h-3.5 w-3.5")}
                      />
                    </span>
                  </span>
                )}
                {article.isVideo && <VideoBadge article={article} big={big} />}
                {article.audioUrl && !article.isVideo && progress > 0 && (
                  // Listened so far, along the bottom of the artwork.
                  <span className="absolute inset-x-0 bottom-0 h-[3px] bg-white/30">
                    <span className="block h-full bg-primary" style={{ width: `${progress}%` }} />
                  </span>
                )}
                {article.isVideo && progress > 0 && (
                  // Watched so far, along the bottom of the picture like YouTube.
                  <span className="absolute inset-x-0 bottom-0 h-[3px] bg-white/30">
                    <span className="block h-full bg-red-600" style={{ width: `${progress}%` }} />
                  </span>
                )}
              </div>
              {!article.isRead && (
                <span
                  className={cn(
                    "absolute h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-background",
                    big ? "left-2.5 top-2.5" : "-left-1 -top-1"
                  )}
                  role="img"
                  aria-label={t("Unread")}
                />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-start gap-3">
                <h2
                  className={cn(
                    "line-clamp-2 flex-1 leading-snug tracking-tight",
                    editorial && (big || lead)
                      ? "font-serif text-[22px] leading-[1.2] md:text-[24px]"
                      : "text-[16.5px] leading-[1.35]",
                    article.isRead
                      ? "font-medium text-muted-foreground"
                      : "font-semibold text-foreground"
                  )}
                >
                  {/* The headline is the card's button for keyboards and screen readers; the
                      whole card still opens on tap. */}
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onClick();
                    }}
                    className="rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    <Highlight text={article.title} query={searchQuery} />
                  </button>
                </h2>
                <time
                  dateTime={article.publishedAt}
                  className="hidden shrink-0 pt-0.5 text-xs text-muted-foreground sm:block"
                >
                  {formatRelativeTime(article.publishedAt)}
                </time>
              </div>

              {summary && (
                <p
                  data-card-summary
                  className="mt-1.5 line-clamp-2 text-[14px] leading-snug text-muted-foreground"
                >
                  <Highlight text={summary} query={searchQuery} />
                </p>
              )}

              <div className="mt-2 flex min-w-0 items-center gap-1.5 text-[12.5px] text-muted-foreground">
                <FeedFavicon title={source.name} faviconUrl={source.faviconUrl} size={14} />
                {/* Keeps a few letters of a long name visible; a short one keeps its own width. */}
                <span className={cn("truncate", source.name.length > 6 && "min-w-[3.5rem]")}>
                  {source.name}
                </span>
                {article.author && article.author !== source.name && (
                  <>
                    <span aria-hidden className="hidden sm:inline">
                      ·
                    </span>
                    <span className="hidden truncate sm:inline">{article.author}</span>
                  </>
                )}
                <span aria-hidden>·</span>
                <span className="shrink-0">
                  {article.isVideo
                    ? article.isShort
                      ? t("Short")
                      : article.durationSeconds
                        ? durationLabel(article.durationSeconds)
                        : t("Video")
                    : article.audioUrl
                      ? article.durationSeconds
                        ? durationLabel(article.durationSeconds)
                        : t("Episode")
                      : `${minutesToRead(article, wpm)} min`}
                </span>
                <span aria-hidden className="sm:hidden">
                  ·
                </span>
                <span className="shrink-0 sm:hidden">
                  {formatRelativeTime(article.publishedAt)}
                </span>
                {article.boosted && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-primary/15 px-1.5 py-px text-[10.5px] font-semibold text-primary">
                    <TrendingUp className="h-3 w-3" /> {t("Boosted")}
                  </span>
                )}
                {isSnoozed(article) && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-px text-[10.5px] font-semibold text-amber-600 dark:text-amber-400">
                    <AlarmClock className="h-3 w-3" /> {formatSnooze(article.snoozedUntil!)}
                  </span>
                )}
                {(article.highlightCount ?? 0) > 0 && (
                  <span
                    className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium"
                    title={`${article.highlightCount} highlight${article.highlightCount === 1 ? "" : "s"}`}
                  >
                    <Highlighter className="h-3 w-3" /> {article.highlightCount}
                  </span>
                )}
                {article.isPromo && (
                  <span className="shrink-0 rounded bg-muted px-1.5 py-px text-[10.5px] font-semibold">
                    {t("Sponsored")}
                  </span>
                )}
                {/* Touch screens: actions sit inline, since there's no hover. */}
                <CardActions
                  article={article}
                  onToggleSave={onToggleSave}
                  onArchive={onArchive}
                  className="-my-1.5 ml-auto [@media(hover:hover)]:hidden"
                />
              </div>

              {/* For You says why it picked this one. */}
              {article.reason && (
                <p className="mt-1 flex items-center gap-1 text-[11px] text-primary">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden />
                  <span className="truncate">{article.reason}</span>
                </p>
              )}

              {article.audioUrl && !article.isVideo && (
                <PlayEpisodeButton article={article} className="mt-2" />
              )}

              {article.topic && article.topic.related.length > 0 && (
                <RelatedCoverage
                  article={article}
                  expanded={showRelated}
                  onToggle={() => setShowRelated((v) => !v)}
                  onSelect={onSelectRelated}
                />
              )}

              {progress > 0 && !article.isVideo && (
                <div
                  className="mt-3 h-[3px] overflow-hidden rounded-full bg-border"
                  role="progressbar"
                  aria-label={t("Reading progress")}
                  aria-valuenow={progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}
            </div>

            {/* Mouse: actions appear over the date on hover, like Readwise. */}
            <CardActions
              article={article}
              onToggleSave={onToggleSave}
              onArchive={onArchive}
              className={cn(
                "absolute right-3 top-3 hidden rounded-lg border bg-popover p-0.5 shadow-sm md:right-4",
                "opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100",
                "[@media(hover:hover)]:flex"
              )}
            />
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        <ContextMenuItem onSelect={() => setSheetOpen(true)} className="gap-2">
          <Eye className="h-4 w-4" /> {t("Quick look")}
        </ContextMenuItem>
        {article.feed.type !== "manual" && (
          <ContextMenuItem onSelect={() => requestSourceSheet(article.feedId)} className="gap-2">
            <Info className="h-4 w-4" /> {t("About")} {source.name}
          </ContextMenuItem>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem
          onSelect={() => {
            haptic();
            onToggleSave();
          }}
          className="gap-2"
        >
          <Bookmark className="h-4 w-4" />
          {article.isSaved ? t("Remove from Later") : t("Read later")}
        </ContextMenuItem>
        {onToggleRead && (
          <ContextMenuItem
            onSelect={() => {
              haptic();
              onToggleRead();
            }}
            className="gap-2"
          >
            <Check className="h-4 w-4" />
            {article.audioUrl && !article.isVideo
              ? article.isRead
                ? t("Mark as unplayed")
                : t("Mark as played")
              : article.isRead
                ? t("Mark as unread")
                : t("Mark as read")}
          </ContextMenuItem>
        )}
        {onMarkAboveRead && (
          <ContextMenuItem
            onSelect={() => {
              haptic();
              onMarkAboveRead();
            }}
            className="gap-2"
          >
            <ArrowUpToLine className="h-4 w-4" />
            {t("Mark everything above as read")}
          </ContextMenuItem>
        )}
        {article.audioUrl && !article.isVideo && (
          <>
            <ContextMenuItem
              onSelect={() => {
                const episode = episodeOf(article);
                if (episode) enqueue(episode, "next");
              }}
              className="gap-2"
            >
              <ListStart className="h-4 w-4" /> {t("Play next")}
            </ContextMenuItem>
            <ContextMenuItem
              onSelect={() => {
                const episode = episodeOf(article);
                if (episode) enqueue(episode, "last");
              }}
              className="gap-2"
            >
              <ListEnd className="h-4 w-4" /> {t("Add to queue")}
            </ContextMenuItem>
          </>
        )}
        <ContextMenuItem onSelect={() => setCollectOpen(true)} className="gap-2">
          <FolderPlus className="h-4 w-4" /> {t("Add to collection")}
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={() => void shareLink(article.title, article.link)}
          className="gap-2"
        >
          <Share className="h-4 w-4" /> {t("Share")}
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={() => window.open(article.link, "_blank", "noopener,noreferrer")}
          className="gap-2"
        >
          <ExternalLink className="h-4 w-4" /> {t("Open original")}
        </ContextMenuItem>
        {!article.isVideo && !article.audioUrl && (
          <ContextMenuItem
            onSelect={() => {
              cacheArticleForOffline(article.id);
              toast.success(tr("Kept for offline reading"));
            }}
            className="gap-2"
          >
            <ArrowDownToLine className="h-4 w-4" /> {t("Save offline")}
          </ContextMenuItem>
        )}
        {onMuteSource && article.feed.type !== "manual" && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              onSelect={onMuteSource}
              className="gap-2 text-destructive focus:text-destructive"
            >
              <EyeOff className="h-4 w-4" /> {t("Mute")} {article.feed.title}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
      <ActionSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={<span className="line-clamp-2 text-base leading-snug">{article.title}</span>}
        header={<QuickLook article={article} sourceName={source.name} />}
        sections={[
          {
            actions: [
              {
                id: "read-now",
                label:
                  article.audioUrl && !article.isVideo
                    ? "Play"
                    : article.isVideo
                      ? "Watch"
                      : "Read",
                icon: article.audioUrl || article.isVideo ? <Play /> : <BookOpen />,
                onSelect: onClick,
              },
              {
                id: "save",
                label: article.isSaved ? "Remove from Later" : "Read later",
                icon: <Bookmark />,
                onSelect: () => {
                  haptic("success");
                  onToggleSave();
                },
              },
              ...(onToggleRead
                ? [
                    {
                      id: "read",
                      label: article.isRead ? "Mark as unread" : "Mark as read",
                      icon: <Check />,
                      onSelect: () => {
                        haptic();
                        onToggleRead();
                      },
                    },
                  ]
                : []),
              ...(onMarkAboveRead
                ? [
                    {
                      id: "above",
                      label: "Mark everything above as read",
                      icon: <ArrowUpToLine />,
                      onSelect: () => {
                        haptic();
                        onMarkAboveRead();
                      },
                    },
                  ]
                : []),
              ...(article.audioUrl && !article.isVideo
                ? [
                    {
                      id: "next",
                      label: "Play next",
                      icon: <ListStart />,
                      onSelect: () => {
                        const episode = episodeOf(article);
                        if (episode) enqueue(episode, "next");
                      },
                    },
                    {
                      id: "queue",
                      label: "Add to queue",
                      icon: <ListEnd />,
                      onSelect: () => {
                        const episode = episodeOf(article);
                        if (episode) enqueue(episode, "last");
                      },
                    },
                  ]
                : []),
              {
                id: "collect",
                label: "Add to collection",
                icon: <FolderPlus />,
                onSelect: () => setCollectOpen(true),
              },
              {
                id: "share",
                label: "Share",
                icon: <Share />,
                onSelect: () => void shareLink(article.title, article.link),
              },
              {
                id: "open",
                label: "Open original",
                icon: <ExternalLink />,
                onSelect: () => window.open(article.link, "_blank", "noopener,noreferrer"),
              },
            ],
          },
          ...(article.feed.type !== "manual"
            ? [
                {
                  actions: [
                    {
                      id: "about",
                      label: `About ${source.name}`,
                      icon: <Info />,
                      onSelect: () => requestSourceSheet(article.feedId),
                    },
                    ...(onMuteSource
                      ? [
                          {
                            id: "mute",
                            label: `Mute ${article.feed.title}`,
                            icon: <EyeOff />,
                            destructive: true,
                            onSelect: onMuteSource,
                          },
                        ]
                      : []),
                  ],
                },
              ]
            : []),
        ]}
      />
      {collectOpen && (
        <CollectionPicker articleId={article.id} open onOpenChange={setCollectOpen} />
      )}
    </ContextMenu>
  );
}
