import { readPref, usePref, writePref } from "@/lib/prefs";
import { stripHtml } from "@/lib/utils";
import { DEFAULT_WPM } from "@/lib/wpm";

// How fast this person reads, in words a minute. Every "4 min" in the app goes through here:
// set by hand in Settings → Reading comfort, or learned from articles read to the end. The
// server counts words; minutes are worked out on the device.

export const SPEED_KEY = "reading-speed";
export const SAMPLES_KEY = "reading-speed-samples";
const KEEP = 20;
/** Learned from this many articles; before that, the usual speed. */
export const ENOUGH = 5;
const MIN_WPM = 100;
const MAX_WPM = 600;

export type SpeedChoice = "auto" | number;
export const SPEED_CHOICES: { value: SpeedChoice; label: string }[] = [
  { value: "auto", label: "Automatic" },
  { value: 160, label: "Calm" },
  { value: 220, label: "Average" },
  { value: 320, label: "Fast" },
];

const NO_SAMPLES: number[] = [];

/** The middle of the recent samples (one odd article doesn't move it), or null for now. */
export function learnedSpeed(samples: number[]): number | null {
  const valid = samples.filter((n) => Number.isFinite(n) && n >= MIN_WPM && n <= MAX_WPM);
  if (valid.length < ENOUGH) return null;
  const sorted = [...valid].sort((a, b) => a - b);
  return Math.round(sorted[Math.floor(sorted.length / 2)] / 10) * 10;
}

export function speedFrom(choice: SpeedChoice, samples: number[]) {
  return choice === "auto" ? (learnedSpeed(samples) ?? DEFAULT_WPM) : choice;
}

export function readingSpeed() {
  return speedFrom(
    readPref<SpeedChoice>(SPEED_KEY, "auto"),
    readPref<number[]>(SAMPLES_KEY, NO_SAMPLES)
  );
}

export function useReadingSpeed() {
  const [choice, setChoice] = usePref<SpeedChoice>(SPEED_KEY, "auto");
  const [samples] = usePref<number[]>(SAMPLES_KEY, NO_SAMPLES);
  return { wpm: speedFrom(choice, samples), choice, setChoice, learned: learnedSpeed(samples) };
}

/** What one sitting with an article says about reading speed, or null when it says nothing. */
export function speedSample({
  words,
  percent,
  seconds,
}: {
  /** The whole article. */
  words: number;
  /** How much of it was scrolled through, 0-100. */
  percent: number;
  /** Time spent with the article in view and the reader there. */
  seconds: number;
}): number | null {
  const read = (words * percent) / 100;
  // Too short or too partial to tell.
  if (percent < 40 || read < 200 || seconds < 20) return null;
  const wpm = read / (seconds / 60);
  // Skimmed to the end, or left open on the table.
  if (wpm < MIN_WPM || wpm > MAX_WPM) return null;
  return Math.round(wpm);
}

export function addSpeedSample(wpm: number) {
  writePref(SAMPLES_KEY, [...readPref<number[]>(SAMPLES_KEY, NO_SAMPLES), wpm].slice(-KEEP));
}

/** Minutes to read an article at this speed. */
export function minutesToRead(
  article: {
    words?: number;
    readingMinutes?: number;
    content?: string | null;
    summary?: string | null;
  },
  wpm: number
) {
  // Lists saved on the device before the server sent `words` only have its minutes.
  const words =
    article.words ??
    (article.readingMinutes
      ? article.readingMinutes * DEFAULT_WPM
      : stripHtml(article.content || article.summary).split(/\s+/).length);
  return Math.max(1, Math.round(words / wpm));
}
