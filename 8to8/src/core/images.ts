export const IMAGE_MAX_BYTES = 400_000;
const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/;

/** Décode une image envoyée par le navigateur. PNG, JPEG ou WebP seulement, 400 ko au plus. */
export function parseImage(dataUrl: string): { type: string; base64: string; bytes: Buffer } {
  const m = DATA_URL.exec(dataUrl);
  if (!m) throw new Error('image_format');
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length === 0 || bytes.length > IMAGE_MAX_BYTES) throw new Error('image_size');
  return { type: m[1], base64: m[2], bytes };
}
