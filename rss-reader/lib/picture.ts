// Pictures at the size they're shown. Sites send 2-4 MB originals for a card a few hundred
// pixels wide; /api/image fetches one, shrinks it to WebP and lets every cache keep it. Done
// by the app itself, so there is no monthly cap and nobody else learns what is being read.

export const PICTURE_WIDTHS = [160, 320, 640, 1080] as const;
export type PictureWidth = (typeof PICTURE_WIDTHS)[number];

// Already small, or served at a chosen size.
const SMALL_ENOUGH = /^https:\/\/(i\.ytimg\.com|img\.youtube\.com|yt3\.|www\.google\.com\/s2)/;

/** Where to load a picture from. Anything that can't be resized keeps its own address. */
export function picture(url: string, width: PictureWidth): string;
export function picture(url: string | null | undefined, width: PictureWidth): string | undefined;
export function picture(url: string | null | undefined, width: PictureWidth) {
  if (!url) return undefined;
  if (!/^https?:\/\//i.test(url) || SMALL_ENOUGH.test(url)) return url;
  if (/\.(gif|svg)(\?|$)/i.test(url)) return url;
  return `/api/image?w=${width}&url=${encodeURIComponent(url)}`;
}
