// @bizcity-layer P permissions
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024) — moved unchanged out of seats.ts: used by seats and by the calendar
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { ERROR_CATALOG, ERROR_CODES, type WorkspaceReason } from '@bizcity/contracts';
import type { Db } from '../../db/client.js';
import { AppError } from '../errors.js';

/**
 * Error carrying a stable workspace reason in `details.reason`.
 * @bizcity-role GRD FND
 */
export function workspaceError(kind: 'forbidden' | 'conflict' | 'validation' | 'not_ready', reason: WorkspaceReason, message: string, more: Record<string, unknown> = {}): AppError {
  const code = { forbidden: ERROR_CODES.FORBIDDEN, conflict: ERROR_CODES.CONFLICT, validation: ERROR_CODES.VALIDATION, not_ready: ERROR_CODES.NOT_READY }[kind];
  return new AppError(code, message, ERROR_CATALOG[code].http, { reason, ...more });
}

/**
 * Run a read that may fail (another owner's code) without breaking the caller's transaction.
 * @bizcity-role FND DAT
 */
export async function guarded<T>(conn: Db, fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  if (!conn.isTransaction) { try { return { ok: true, value: await fn() }; } catch (error) { return { ok: false, error }; } }
  const name = sql.id(`ws_${randomUUID().replaceAll('-', '')}`);
  await sql`SAVEPOINT ${name}`.execute(conn);
  try { const value = await fn(); await sql`RELEASE SAVEPOINT ${name}`.execute(conn); return { ok: true, value }; } catch (error) {
    await sql`ROLLBACK TO SAVEPOINT ${name}`.execute(conn); return { ok: false, error };
  }
}
