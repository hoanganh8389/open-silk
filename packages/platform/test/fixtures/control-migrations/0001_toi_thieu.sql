-- [2026-12-04 09:31 AM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 4 (TE0-5, diễn tập khôi phục) — LƯỢC ĐỒ ĐIỀU KHIỂN TỐI THIỂU CHỈ CHO TEST.
-- Trích các cột mà db/site-backup.ts và db/site-registry.ts đọc / ghi, từ open-ketoan db/control-migrations 0001 · 0002 · 0004 · 0005 (origin/main 10423fa9).
-- Lõi CHƯA mang control-migrations của mình (PHASE-001 R-3 — L-154): tới lúc lõi có, test trỏ sang thư mục thật và xoá tệp này.
CREATE TABLE IF NOT EXISTS sites (
  id              text PRIMARY KEY,
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z][a-z0-9-]{2,29}$' AND slug !~ '-$' AND slug !~ '--'),
  display_name    text NOT NULL DEFAULT '',
  status          text NOT NULL DEFAULT 'provisioning'
                  CHECK (status IN ('provisioning', 'active', 'suspended', 'upgrading', 'migration_failed', 'deleted')),
  db_host         text NOT NULL,
  db_port         integer NOT NULL DEFAULT 5432,
  db_name         text NOT NULL UNIQUE CHECK (db_name ~ '^[a-z_][a-z0-9_]{0,62}$'),
  schema_version  text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  db_app_role     text,
  db_secrets_enc  text,
  resume_status   text CHECK (resume_status IS NULL OR resume_status IN ('active', 'suspended')),
  restored_at     timestamptz,
  restored_from   text,
  previous_db     text
);
CREATE TABLE IF NOT EXISTS site_domains (
  domain      text PRIMARY KEY,
  site_id     text NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  is_primary  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS site_backups (
  id              text PRIMARY KEY,
  site_id         text NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
  file            text NOT NULL,
  bytes           bigint NOT NULL CHECK (bytes >= 0),
  tables          integer NOT NULL CHECK (tables >= 0),
  schema_version  text,
  reason          text NOT NULL DEFAULT 'manual' CHECK (reason IN ('manual', 'schedule', 'migrate', 'import')),
  verified        boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);
