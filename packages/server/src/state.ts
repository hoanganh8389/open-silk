// @bizcity-layer S server
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-05 05:00 PM Johnny Chu - Chu Hoàng Anh] UAR-01 (S004-W3-1, docs/uar/20 §8) — trạng thái INSTANCE của Runner là state machine tường minh (R-PLAT-6):
//   luật chuyển là hàm thuần có vector (test server-state); không rải if ở bootstrap.

export type InstanceState = 'CREATED' | 'STARTING' | 'READY' | 'DEGRADED' | 'DRAINING' | 'STOPPED' | 'START_FAILED';
export type InstanceEvent = 'start' | 'started' | 'start_failed' | 'degrade' | 'recover' | 'drain' | 'stopped';

const T: Record<InstanceState, Partial<Record<InstanceEvent, InstanceState>>> = {
  CREATED: { start: 'STARTING' },
  STARTING: { started: 'READY', start_failed: 'START_FAILED' },
  READY: { degrade: 'DEGRADED', drain: 'DRAINING' },
  DEGRADED: { recover: 'READY', drain: 'DRAINING' },
  DRAINING: { stopped: 'STOPPED' },
  STOPPED: {},
  START_FAILED: { stopped: 'STOPPED' },
};

/** Trạng thái kế tiếp, hoặc `null` khi bước chuyển không hợp lệ (người gọi ném lỗi có mã). */
export function decideInstance(prev: InstanceState, ev: InstanceEvent): InstanceState | null {
  return T[prev][ev] ?? null;
}

/** Nhận traffic nghiệp vụ được không (liveness luôn trả, readiness theo đây). */
export const acceptsTraffic = (s: InstanceState): boolean => s === 'READY' || s === 'DEGRADED';
