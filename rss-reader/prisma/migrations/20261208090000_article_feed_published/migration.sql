-- Newest article per source in a few milliseconds instead of reading the whole table
-- (lib/feed-latest.ts). Additive; building it on ~20,000 rows takes well under a second.
CREATE INDEX IF NOT EXISTS "Article_feedId_publishedAt_idx" ON "Article"("feedId", "publishedAt" DESC);
