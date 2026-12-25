-- Two small partial indexes for the hourly runs (lib/video-ai.ts): videos and episodes still
-- waiting for a transcript, and articles someone has started. Without them each run read most
-- of the articles table. Additive. Prisma can't describe partial indexes in the schema and
-- leaves them alone (`prisma migrate diff` stays empty).
CREATE INDEX IF NOT EXISTS "Article_media_waiting_idx" ON "Article"("publishedAt" DESC)
  WHERE "transcript" IS NULL AND ("isVideo" OR "audioUrl" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "Article_started_idx" ON "Article"("publishedAt" DESC)
  WHERE "watchedSeconds" > 0 OR "readProgress" > 0;
