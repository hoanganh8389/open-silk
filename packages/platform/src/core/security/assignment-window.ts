// @bizcity-layer P permissions
// [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — MỘT điều kiện "lần gán còn hiệu lực" cho mọi nơi đọc user_role_assignments.
import { sql } from 'kysely';

const TODAY_VN = sql`(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;

/**
 * SQL: the assignment window of alias `a` has not ended (date window and `valid_until`); it may not have started yet.
 * @bizcity-role GRD DAT
 */
export const assignmentNotEnded = sql<boolean>`((a.valid_to IS NULL OR a.valid_to >= ${TODAY_VN}) AND (a.valid_until IS NULL OR a.valid_until > now()))`;

/**
 * SQL: the assignment of alias `a` is inside its window now (date window, `valid_from_at`, `valid_until`; half-open). Revocation is checked by the caller.
 * @bizcity-role GRD DAT
 */
export const assignmentInWindow = sql<boolean>`(a.valid_from <= ${TODAY_VN} AND (a.valid_from_at IS NULL OR a.valid_from_at <= now()) AND ${assignmentNotEnded})`;
