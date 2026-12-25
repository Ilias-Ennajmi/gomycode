"use client";

import * as React from "react";
import { Headphones, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useReaderState } from "@/lib/hooks/useReaderState";
import { useAudio } from "@/components/audio/AudioProvider";
import {
  PlayPauseButton,
  SkipButton,
  SnipButton,
  usePlayerTime,
} from "@/components/audio/PlayerControls";
import { useVideoExtras } from "@/lib/hooks/useVideo";
import { useT } from "@/lib/i18n";
import { picture } from "@/lib/picture";

/** Three little bars dancing on the artwork while something plays. */
function Equalizer() {
  return (
    <span
      aria-hidden
      className="absolute inset-0 flex items-end justify-center gap-[3px] rounded-lg bg-black/35 pb-2"
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="w-[3px] rounded-sm bg-white animate-equalize motion-reduce:animate-none"
          style={{ animationDelay: `${i * 140}ms`, height: "40%" }}
        />
      ))}
    </span>
  );
}

/** A thin line across the top of the bar: how far into the episode. */
function BarProgress() {
  const { duration } = useAudio();
  const current = usePlayerTime();
  const percent = duration ? Math.min(100, (current / duration) * 100) : 0;
  return (
    <span className="absolute inset-x-0 top-0 h-0.5 bg-border" aria-hidden>
      <span className="block h-full bg-primary" style={{ width: `${percent}%` }} />
    </span>
  );
}

/** The chapter playing now, when the episode has chapters. */
function CurrentChapter({ episodeId, fallback }: { episodeId: string; fallback: string }) {
  const { extras } = useVideoExtras(episodeId);
  const current = usePlayerTime();
  let title: string | null = null;
  for (const chapter of extras?.chapters ?? []) {
    if (chapter.t <= current + 0.5) title = chapter.title;
  }
  return <>{title ?? fallback}</>;
}

/**
 * The episode playing (or paused), at the bottom of every screen: tap it to open the
 * episode, play and pause, jump ahead. Hidden while that episode is open in the reader,
 * which has the full player.
 */
export function NowPlayingBar() {
  const { t } = useT();
  const { episode, playing, close, setExpanded } = useAudio();
  const { selectedArticleId, mobilePane } = useReaderState();
  const swipe = React.useRef<number | null>(null);
  if (!episode) return null;

  // The open episode has the full player: on phones when the reader covers the screen, on
  // wider screens whenever it's the one open.
  const openHere = selectedArticleId === episode.id;
  const hidden = openHere && mobilePane === "reader";

  return (
    <div
      className={cn(
        "relative shrink-0 border-t bg-background",
        // Phones: the tab bar under it takes the safe area, except in the reader.
        mobilePane === "reader" ? "pb-safe" : "md:pb-safe",
        hidden && "hidden",
        openHere && "md:hidden"
      )}
      role="region"
      aria-label={t("Now playing")}
    >
      <span
        aria-hidden
        className="absolute left-1/2 top-1.5 h-1 w-8 -translate-x-1/2 rounded-full bg-border"
      />
      <BarProgress />
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-3">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          onTouchStart={(event) => (swipe.current = event.touches[0].clientY)}
          onTouchEnd={(event) => {
            // A flick upward opens the full player too.
            if (swipe.current !== null && swipe.current - event.changedTouches[0].clientY > 40) {
              setExpanded(true);
            }
            swipe.current = null;
          }}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-label={`Open the player for ${episode.title}`}
        >
          {episode.imageUrl ? (
            <span className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={picture(episode.imageUrl, 160)}
                alt=""
                referrerPolicy="no-referrer"
                className="h-11 w-11 rounded-lg object-cover shadow-sm"
              />
              {playing && <Equalizer />}
            </span>
          ) : (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Headphones className="h-5 w-5" />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold leading-tight">
              {episode.title}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {playing ? t("Playing · ") : t("Paused · ")}
              <CurrentChapter episodeId={episode.id} fallback={episode.feedTitle} />
            </span>
          </span>
        </button>
        <SnipButton className="h-9 w-9" />
        <SkipButton seconds={-15} className="hidden sm:flex" />
        <PlayPauseButton size="sm" />
        <SkipButton seconds={30} />
        {!playing && (
          <button
            type="button"
            onClick={close}
            aria-label={t("Close the player")}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
