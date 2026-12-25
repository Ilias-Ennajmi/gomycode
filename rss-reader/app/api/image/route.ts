import { NextRequest, NextResponse } from "next/server";
import { PICTURE_WIDTHS } from "@/lib/picture";
import { fetchPublic } from "@/lib/public-url";

export const runtime = "nodejs";
export const maxDuration = 20;

const MAX_BYTES = 15_000_000;
const MONTH = 30 * 24 * 60 * 60;

async function readUpTo(res: Response, max: number) {
  if (Number(res.headers.get("content-length") ?? 0) > max || !res.body) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
}

/**
 * A picture from an article, shrunk to one of a few widths (lib/picture.ts). Behind the
 * password like everything else. Whatever goes wrong (the site refuses, an animation, a
 * format sharp can't read), the browser is sent to the original, so a picture is never lost.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url") ?? "";
  const width = Number(request.nextUrl.searchParams.get("w"));
  if (!/^https?:\/\//i.test(url) || !PICTURE_WIDTHS.some((w) => w === width)) {
    return NextResponse.json({ error: "Bad picture" }, { status: 400 });
  }
  const original = () => {
    // Only for an <img>: opened as a page, this must not forward people to any address.
    const dest = request.headers.get("sec-fetch-dest");
    if (dest && dest !== "image" && dest !== "empty") {
      return NextResponse.json({ error: "No picture" }, { status: 404 });
    }
    return NextResponse.redirect(url, {
      status: 302,
      headers: { "Cache-Control": "private, max-age=86400" },
    });
  };
  try {
    const res = await fetchPublic(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/*;q=0.8",
      },
      signal: AbortSignal.timeout(10_000),
    });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(jpe?g|pjpeg|png|webp|avif)/i.test(type)) return original();
    const bytes = await readUpTo(res, MAX_BYTES);
    if (!bytes) return original();
    // Loaded here so that a server without the native library still shows the originals.
    const { default: sharp } = await import("sharp");
    const source = sharp(bytes, { limitInputPixels: 60_000_000, failOn: "none" });
    if (((await source.metadata()).pages ?? 1) > 1) return original();
    const small = await source
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 74 })
      .toBuffer();
    return new NextResponse(new Uint8Array(small), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": `private, max-age=${MONTH}, immutable`,
      },
    });
  } catch {
    return original();
  }
}
