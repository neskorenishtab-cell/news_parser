import type { sql } from './db';
type Query=ReturnType<typeof sql>;

// One PostgreSQL statement per migration: DDL, backfill and version commit together.
// The transaction lock serializes cold starts even with pooled HTTP connections.
export async function migrateArchive(q:Query) {
  await q`DO $migration$
  BEGIN
    PERFORM pg_advisory_xact_lock(719420,13);
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    );
    IF EXISTS (SELECT 1 FROM schema_migrations WHERE version=1) THEN RETURN; END IF;
    CREATE TABLE IF NOT EXISTS feed_articles (
      feed text NOT NULL, url text NOT NULL, title text NOT NULL, summary text NOT NULL,
      published timestamptz NOT NULL, PRIMARY KEY(feed,url)
    );
    CREATE TABLE IF NOT EXISTS telegram_posts (
      url text PRIMARY KEY, channel text NOT NULL, body text NOT NULL, published timestamptz NOT NULL
    );
    CREATE INDEX IF NOT EXISTS feed_articles_date ON feed_articles(published DESC);
    CREATE INDEX IF NOT EXISTS telegram_channel_time ON telegram_posts(channel,published DESC);
    CREATE INDEX IF NOT EXISTS articles_by_url ON feed_articles(url);
    CREATE TABLE material_versions (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      origin text NOT NULL, url text NOT NULL, title text NOT NULL, body text NOT NULL,
      published timestamptz NOT NULL, replaced_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX material_versions_source ON material_versions(url,origin,id DESC);
    CREATE FUNCTION news_archive_previous() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF TG_TABLE_NAME='feed_articles' THEN
        INSERT INTO material_versions(origin,url,title,body,published)
          VALUES(OLD.feed,OLD.url,OLD.title,OLD.summary,OLD.published);
      ELSE
        INSERT INTO material_versions(origin,url,title,body,published)
          VALUES('@'||OLD.channel,OLD.url,'',OLD.body,OLD.published);
      END IF;
      RETURN NEW;
    END $fn$;
    CREATE TRIGGER archive_article AFTER UPDATE ON feed_articles FOR EACH ROW
      WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION news_archive_previous();
    CREATE TRIGGER archive_post AFTER UPDATE ON telegram_posts FOR EACH ROW
      WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION news_archive_previous();
    INSERT INTO schema_migrations(version,name) VALUES(1,'material_versions');
  END $migration$`;
}

export async function migrateMaterials(q:Query) {
  await migrateArchive(q);
  await q`DO $migration$
  BEGIN
    PERFORM pg_advisory_xact_lock(719420,13);
    IF EXISTS (SELECT 1 FROM schema_migrations WHERE version=2) THEN RETURN; END IF;
    ALTER TABLE drafts ADD COLUMN previous_draft_id integer REFERENCES drafts(id) ON DELETE SET NULL,
      ADD COLUMN relation_note text;
    CREATE INDEX drafts_previous ON drafts(previous_draft_id) WHERE previous_draft_id IS NOT NULL;
    CREATE TABLE draft_sources (
      draft_id integer NOT NULL REFERENCES drafts(id) ON DELETE CASCADE, url text NOT NULL
    );
    CREATE INDEX draft_sources_by_draft ON draft_sources(draft_id);
    CREATE INDEX draft_sources_by_url ON draft_sources USING hash(url);
    CREATE FUNCTION news_index_sources() RETURNS trigger LANGUAGE plpgsql AS $fn$
    BEGIN
      IF TG_OP='UPDATE' THEN DELETE FROM draft_sources WHERE draft_id=NEW.id; END IF;
      INSERT INTO draft_sources(draft_id,url)
        SELECT DISTINCT NEW.id,s->>'url' FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(NEW.sources)='array' THEN NEW.sources ELSE '[]'::jsonb END
        ) s WHERE s->>'url'<>'';
      RETURN NEW;
    END $fn$;
    CREATE TRIGGER index_draft_sources AFTER INSERT OR UPDATE OF sources ON drafts
      FOR EACH ROW EXECUTE FUNCTION news_index_sources();
    INSERT INTO draft_sources(draft_id,url)
      SELECT DISTINCT d.id,s->>'url' FROM drafts d CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(d.sources)='array' THEN d.sources ELSE '[]'::jsonb END
      ) s WHERE s->>'url'<>'';
    INSERT INTO schema_migrations(version,name) VALUES(2,'draft_relations');
  END $migration$`;
}
