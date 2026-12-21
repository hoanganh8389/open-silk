-- [2026-12-22 12:35 AM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024) — the hour a store's business day begins; a store that sells past midnight sets 04:00. Real apps also keep who changed it, when, and from which day it applies.
ALTER TABLE store_places ADD COLUMN day_cutoff text NOT NULL DEFAULT '00:00' CHECK (day_cutoff ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
