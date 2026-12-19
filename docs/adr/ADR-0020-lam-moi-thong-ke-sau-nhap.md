# ADR-0020 — Refresh table statistics after a large import

<!-- [2026-12-18 11:05 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 Q-STAB-5 A — đề xuất, chờ chủ duyệt cơ chế quyền và lane R nhận -->

**Status:** Accepted. The owner chose option A of Q-STAB-5 on 2026-12-18 ("đồng ý A") and approved D2 and the core work on 2026-12-19 ("duyệt và làm luôn phần lõi"). <!-- [2026-12-19 03:30 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R — chủ duyệt; ghi đúng cách đã làm -->
**Lane:** core code done by lane I on the owner's instruction (2026-12-19); the PS-01 verifier stays with lane I.
**Related:** ADR-0013 (app runtime role), [STABILITY-BLOCKED-DECISIONS](../trust/STABILITY-BLOCKED-DECISIONS.md) PERF-PS01 · Q-STAB-5, PS-01 in `docs/trust/stability-properties.json`.

## 1. Context

PS-01 (latency SLO) fails on linux-ref. The main cause has been measured: right after 10 000 rows are added to a tenant, Postgres still holds stale statistics. It estimates 24 rows and plans the default list as Bitmap Heap Scan + sort of every row of the tenant (5.1 ms). After `ANALYZE` it uses the existing `(tenant_id, code)` index with Incremental Sort and reads 52 rows (0.17 ms). With `ANALYZE` after seeding, the approved PS-01 profile drops from p95 61.2 ms to 22.3 ms (run `stab-20261218T154430Z`). Autovacuum fixes this on its own after up to a minute (`autovacuum_naptime`). Until then every list of that tenant is slow, which is exactly the "open the list right after importing" moment.

The core cannot simply run `ANALYZE` after an import. Under ADR-0013 the app runtime role does not own tables, and on Postgres 16 `ANALYZE` by a non-owner prints `WARNING: permission denied to analyze "<table>", skipping it` and does nothing (checked on PG 16.15). There is no error, so a naive call would look like it worked.

## 2. Decisions (proposed)

- **D1 — When.** After an entity import writes at least `REFRESH_STATS_MIN_ROWS` = 1 000 rows (`packages/platform/src/db/refresh-stats.ts`). Both paths, synchronous `import` and the background `importStart` job, go through `EntityImporter.insert`, which makes the call. Smaller imports rely on autovacuum.
- **D2 — How (approved).** Migration `0027_platform_lam_moi_thong_ke.sql` adds `bizcity_refresh_stats(rel regclass) RETURNS text`, `SECURITY DEFINER`, `SET search_path = pg_catalog`, owned by the migration owner, `EXECUTE` revoked from `PUBLIC`. It accepts only an ordinary or partitioned table in `public` or a `mod_*` schema and raises `42501` for anything else. When the function owner itself may not analyze the table (superuser, table owner role or database owner), it returns `not_owner` instead of running a silent no-op `ANALYZE`. The runtime role gets `EXECUTE` through the ADR-0013 grants and default privileges. The migration is reversible: `down/0027_platform_lam_moi_thong_ke.sql` drops the function.
- **D3 — Never fail the import.** The call runs at the end of `insert`, inside the import transaction, under `SAVEPOINT bizcity_refresh_stats`. Running in the same transaction keeps one code path for both import paths and needs no change to the public `EntityImporter` interface; `ANALYZE` in a transaction counts the rows that transaction has just written. The cost is that `ShareUpdateExclusiveLock` on the table is held until the import commits. That lock blocks only other `ANALYZE` / `VACUUM` / some DDL, not reads or writes. On error the savepoint is rolled back, one warning is emitted (`BIZCITY_REFRESH_STATS`: table, row count, error code, no data) and the import result is unchanged.
- **D4 — Evidence.** `packages/platform/test/perf-ps01-refresh-stats.test.mjs`, run as the non-superuser role `oc_app`: (1) a direct `ANALYZE` by that role leaves `pg_class.reltuples` at −1; (2) an import of 1 000 rows refreshes statistics and the default list plan uses `golden_nhom_khach_tenant_id_code_key`; (3) 999 rows do not; (4) a catalog table and a view are refused with `42501`; (5) with `EXECUTE` revoked the import still writes every row, emits exactly one warning and does not report statistics it did not refresh. Removing the call from `insert` turns (2) and (5) red. PS-01 seeds its 10 000 rows through the golden import action (`napQuaNhap` in `test/_stab-load.mjs`), not raw SQL. The SLO and load profile do not change.

## 3. Alternatives considered

- **Verifier runs `ANALYZE` itself (Q-STAB-5 B).** Rejected by the owner: it changes the measurement condition and leaves the post-import window slow in production.
- **Lower per-table autovacuum thresholds in migrations.** Still waits up to `autovacuum_naptime`. Does not close the window.
- **Give the runtime role table ownership or `pg_maintain`.** The first breaks ADR-0013. The second exists only from Postgres 17.

## 4. Consequences

- One new privileged function in core. Its surface is a single `ANALYZE` on an allowed table. The cost is bounded by the table size and only runs after imports of ≥ 1 000 rows.
- PS-01 stays FAIL until the change ships and a DEEP run on linux-ref passes. No rerun-until-green.
