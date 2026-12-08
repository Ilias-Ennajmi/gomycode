import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sqlName } from "@/lib/db";

/**
 * When each source last published, from the index on (feedId, publishedAt): one short lookup
 * per source. `groupBy` + `max` read every row of the articles table (20,000 and growing), and
 * it ran on every app open. Sources with no articles are left out of the map.
 */
export async function lastPublishedByFeed(feedIds?: string[]): Promise<Map<string, Date>> {
  const only = feedIds ? Prisma.sql`WHERE f."id" IN (${Prisma.join(feedIds)})` : Prisma.empty;
  if (feedIds && feedIds.length === 0) return new Map();
  const rows = await prisma.$queryRaw<{ id: string; last: Date | null }[]>(Prisma.sql`
    SELECT f."id", (
      SELECT a."publishedAt" FROM ${sqlName("Article")} a
      WHERE a."feedId" = f."id"
      ORDER BY a."publishedAt" DESC
      LIMIT 1
    ) AS "last"
    FROM ${sqlName("Feed")} f
    ${only}
  `);
  const map = new Map<string, Date>();
  for (const row of rows) if (row.last) map.set(row.id, row.last);
  return map;
}
