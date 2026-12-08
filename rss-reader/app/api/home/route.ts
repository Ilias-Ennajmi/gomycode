import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ARTICLE_FEED_INCLUDE,
  ARTICLE_LIST_OMIT,
  notSnoozed,
  serializeArticle,
} from "@/lib/articles";
import { getFilterRules, hiddenArticleClauses } from "@/lib/filters";
import { reportProblem } from "@/lib/errlog";

export const dynamic = "force-dynamic";

/**
 * The home page's own blocks: what was started and not finished (articles part-read,
 * videos and episodes part-played), newest first.
 */
export async function GET() {
  try {
    const rules = await getFilterRules();
    const started = await prisma.article.findMany({
      where: {
        isRead: false,
        OR: [
          { readProgress: { gte: 10, lte: 90 }, isVideo: false, audioUrl: null },
          { watchedSeconds: { gt: 30 } },
        ],
        AND: [...hiddenArticleClauses(rules), notSnoozed()],
      },
      orderBy: { publishedAt: "desc" },
      take: 6,
      include: ARTICLE_FEED_INCLUDE,
      omit: ARTICLE_LIST_OMIT,
    });
    return NextResponse.json({ continue: started.map(serializeArticle) });
  } catch (error) {
    await reportProblem("GET /api/home", error);
    return NextResponse.json({ continue: [] });
  }
}
