import { parseHTML } from "linkedom";

// Pages and feeds come from anyone, and the HTML parser's time grows much faster than the
// page when tags are nested thousands deep (GHSA advisories on domutils and htmlparser2 have
// no fixed linkedom yet). So everything goes through here: an oversized or absurdly nested
// document is reduced to its text instead of being parsed.

/** Characters: the largest article stored so far is under 130,000. */
export const MAX_HTML = 3_000_000;
/** Real pages stay under a hundred or so. */
export const MAX_DEPTH = 1_000;

// Tags that are always closed when written properly. <p>, <li>, <td> and friends may
// legally be left open, so counting them would call an old-fashioned page "deep".
const NESTING =
  /<(\/?)(?:div|span|section|article|main|aside|header|footer|nav|table|tbody|ul|ol|dl|blockquote|figure|a|b|i|u|s|em|strong|small|big|font|center|sup|sub|code|pre|form|fieldset|svg|g|details|button|label)\b[^<>]*>/gi;

export function nestingDepth(html: string) {
  let depth = 0;
  let deepest = 0;
  for (const match of html.matchAll(NESTING)) {
    if (match[1]) depth = Math.max(0, depth - 1);
    else if (++depth > deepest) deepest = depth;
  }
  return deepest;
}

/** The HTML as it is, or only its words when it isn't safe to parse. */
export function parseable(html: string) {
  if (html.length <= MAX_HTML && nestingDepth(html) <= MAX_DEPTH) return html;
  const text = html.slice(0, MAX_HTML).replace(/<[^<>]*>/g, " ");
  return `<p>${text.replace(/[<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200_000)}</p>`;
}

/** A document around a fragment of article HTML. */
export function parseFragment(html: string) {
  return parseHTML(`<!doctype html><html><body>${parseable(html)}</body></html>`);
}

/**
 * A page's text, read only as far as the limit: a server that never stops sending doesn't
 * fill the function's memory. Null when the page is larger than that.
 */
export async function readHtml(res: Response): Promise<string | null> {
  if (Number(res.headers.get("content-length") ?? 0) > MAX_HTML * 2) return null;
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let html = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return html + decoder.decode();
    html += decoder.decode(value, { stream: true });
    if (html.length > MAX_HTML) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
  }
}
