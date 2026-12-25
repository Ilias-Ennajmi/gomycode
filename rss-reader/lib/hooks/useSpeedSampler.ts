"use client";

import * as React from "react";
import { addSpeedSample, speedSample } from "@/lib/reading-speed";

// Someone who hasn't scrolled, touched or typed for this long isn't reading any more.
const IDLE_MS = 40_000;
/** More than this at once is a jump (resume, a contents link, the scrollbar), not reading. */
const JUMP = 25;

/**
 * Times an article while it is actually being read (in view, with some sign of life, not
 * read aloud) and keeps what that says about reading speed once it's left.
 */
export function useSpeedSampler({
  articleId,
  words,
  progress,
  paused,
}: {
  /** Null for videos and episodes. */
  articleId: string | null;
  words: number;
  /** 0-100. */
  progress: number;
  /** Being listened to rather than read. */
  paused: boolean;
}) {
  const sitting = React.useRef({ last: 0, read: 0, ms: 0, alive: 0, spoiled: false });
  const wordsRef = React.useRef(words);
  wordsRef.current = words;
  const pausedRef = React.useRef(paused);
  pausedRef.current = paused;

  React.useEffect(() => {
    if (!articleId) return;
    const now = { last: 0, read: 0, ms: 0, alive: Date.now(), spoiled: false };
    sitting.current = now;
    const alive = () => {
      now.alive = Date.now();
    };
    const events = ["pointerdown", "wheel", "touchmove", "keydown"] as const;
    events.forEach((name) => window.addEventListener(name, alive, { passive: true }));
    let before = Date.now();
    const timer = window.setInterval(() => {
      const at = Date.now();
      // A laptop that slept wakes with one enormous tick.
      const elapsed = Math.min(at - before, 2_000);
      before = at;
      if (pausedRef.current) now.spoiled = true;
      if (document.visibilityState === "visible" && at - now.alive < IDLE_MS) now.ms += elapsed;
    }, 1_000);
    return () => {
      window.clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, alive));
      if (now.spoiled) return;
      const wpm = speedSample({
        words: wordsRef.current,
        percent: now.read,
        seconds: now.ms / 1000,
      });
      if (wpm) addSpeedSample(wpm);
    };
  }, [articleId]);

  React.useEffect(() => {
    const now = sitting.current;
    const step = progress - now.last;
    if (step <= 0) return;
    now.last = progress;
    if (step <= JUMP) {
      now.read += step;
      now.alive = Date.now();
    }
  }, [progress]);
}
