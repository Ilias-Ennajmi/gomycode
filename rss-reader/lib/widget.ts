import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getFilterRules, hiddenArticleClauses } from "@/lib/filters";
import { notSnoozed } from "@/lib/articles";

// The Android home-screen widget. It is native code, so it has no session cookie; it gets a
// key of its own that opens one thing only, the few lines below. The server keeps the key's
// hash, making a new one replaces the old, and removing it in Settings blanks the widget.

const KEY = "widget-key";

interface Stored {
  hash: string;
  at: string;
}

const hashOf = (key: string) => createHash("sha256").update(key).digest();

async function stored(): Promise<Stored | null> {
  const row = await prisma.setting.findUnique({ where: { key: KEY } });
  try {
    return row ? (JSON.parse(row.value) as Stored) : null;
  } catch {
    return null;
  }
}

/** A new key, shown once. 43 characters of base64url: WidgetConnectActivity checks the shape. */
export async function createWidgetKey() {
  const key = `rw_${randomBytes(32).toString("base64url")}`;
  const value = JSON.stringify({
    hash: hashOf(key).toString("hex"),
    at: new Date().toISOString(),
  } satisfies Stored);
  await prisma.setting.upsert({
    where: { key: KEY },
    update: { value },
    create: { key: KEY, value },
  });
  return key;
}

export async function removeWidgetKey() {
  await prisma.setting.deleteMany({ where: { key: KEY } });
}

export async function widgetConnectedAt() {
  return (await stored())?.at ?? null;
}

export async function isWidgetKey(key: string | null | undefined) {
  if (!key?.startsWith("rw_")) return false;
  const saved = await stored();
  if (!saved) return false;
  const expected = Buffer.from(saved.hash, "hex");
  const given = hashOf(key);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const STORIES = 3;

/** Three unread stories (the day's most covered first, then the newest) and Later's length. */
export async function widgetData() {
  const rules = await getFilterRules();
  const visible = {
    isRead: false,
    isPromo: false,
    isShort: false,
    publishedAt: { gte: new Date(Date.now() - 2 * DAY_MS) },
    feed: { inForYou: true, type: { not: "manual" as const } },
    AND: [...hiddenArticleClauses(rules), notSnoozed()],
  };
  const select = { id: true, title: true, topicId: true, feed: { select: { title: true } } };
  const [covered, newest, later] = await Promise.all([
    prisma.article.findMany({
      where: { ...visible, topicId: { not: null } },
      orderBy: [{ topic: { articles: { _count: "desc" } } }, { publishedAt: "desc" }],
      take: 20,
      select,
    }),
    prisma.article.findMany({
      where: visible,
      orderBy: { publishedAt: "desc" },
      take: STORIES * 3,
      select,
    }),
    prisma.article.count({ where: { isSaved: true, archivedAt: null, AND: [notSnoozed()] } }),
  ]);
  const seen = new Set<string>();
  const stories = [...covered, ...newest]
    .filter((article) => {
      // One line per story, whoever tells it.
      const story = article.topicId ?? article.id;
      if (seen.has(story)) return false;
      seen.add(story);
      return true;
    })
    .slice(0, STORIES)
    .map((article) => ({
      id: article.id,
      title: article.title.slice(0, 200),
      source: article.feed.title,
    }));
  return { stories, later };
}
