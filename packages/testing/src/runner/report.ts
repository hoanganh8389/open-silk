// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-13 02:19 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-03 — đọc reporter JSON CÓ SẴN của Vitest: từng tệp + số ca; không đọc được ⇒ null (không đoán)
import path from 'node:path';
import type { CaseCounts } from '../evidence/index.js';

// [2026-12-13 07:09 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 — ca `pending` của Vitest là ca CHƯA CHẠY (worker chết giữa chừng, `success: true`), không phải ca bỏ qua
/** Terminal outcome of one test file; `notRun` counts cases the runner listed but never finished. */
export interface FileOutcome { file: string; failed: boolean; passed: number; failures: number; skipped: number; todo: number; notRun: number; crash?: string }

// [2026-12-20 12:14 AM Johnny Chu - Chu Hoàng Anh] L-160 — tiến trình chạy tệp test chết native (không phải ca trượt): đọc mã thoát từ TAP; chỉ khối của TỆP (thụt 2 dấu cách), không phải của ca con
const CRASH_SIGNALS = new Set(['SIGABRT', 'SIGSEGV', 'SIGBUS', 'SIGILL', 'SIGFPE', 'SIGTRAP']);
const CTRL_C = 0xc000013a;
const isCrashExit = (code: number): boolean => code === 134 || (code >= 0xc0000000 && code !== CTRL_C);

/**
 * How the process of a `node --test` file died, read from its TAP report; null when it was not a native crash.
 * @bizcity-role TST
 * @bizcity-use Khi cần phân biệt tiến trình test sập native (0xC0000409, SIGSEGV) với ca test trượt.
 */
export function parseNodeCrash(tap: string): string | null {
  const exit = Number(/^ {2}exitCode: (\d+)\r?$/m.exec(tap)?.[1] ?? 0);
  const signal = /^ {2}signal: '?(SIG[A-Z]+)'?\r?$/m.exec(tap)?.[1];
  if (signal && CRASH_SIGNALS.has(signal)) return signal;
  return isCrashExit(exit) ? `exit ${exit} (0x${exit.toString(16).toUpperCase()})` : null;
}

interface VitestFile { name?: unknown; status?: unknown; assertionResults?: { status?: unknown }[] }

function outcomeOf(raw: VitestFile, appDir: string): FileOutcome | null {
  if (typeof raw.name !== 'string' || !Array.isArray(raw.assertionResults)) return null;
  const n = (status: string): number => raw.assertionResults!.filter((a) => a.status === status).length;
  const passed = n('passed'); const failures = n('failed'); const todo = n('todo'); const skipped = n('skipped');
  return {
    file: path.relative(appDir, raw.name).split(path.sep).join('/'),
    failed: raw.status !== 'passed' || failures > 0,
    passed, failures, todo, skipped, notRun: raw.assertionResults.length - passed - failures - todo - skipped,
  };
}

/**
 * Per-file outcomes from a Vitest JSON report, or null when the report is not readable.
 * @bizcity-role TST
 * @bizcity-use Khi cần đọc báo cáo JSON của Vitest (vitest json reporter) để biết từng tệp test đạt hay đỏ.
 */
export function parseVitestFiles(text: string, appDir: string): FileOutcome[] | null {
  let data: { testResults?: VitestFile[] };
  try { data = JSON.parse(text) as { testResults?: VitestFile[] }; } catch { return null; }
  if (!Array.isArray(data.testResults)) return null;
  const files = data.testResults.map((f) => outcomeOf(f, appDir));
  return files.every((f) => f !== null) ? (files as FileOutcome[]) : null;
}

/**
 * Case counts over some file outcomes.
 * @bizcity-role TST
 */
export function caseCounts(files: FileOutcome[]): CaseCounts {
  const sum = (key: 'passed' | 'failures' | 'skipped' | 'todo' | 'notRun'): number => files.reduce((a, f) => a + f[key], 0);
  const c = { passed: sum('passed'), failed: sum('failures'), skipped: sum('skipped'), todo: sum('todo'), cancelled: sum('notRun') };
  return { level: 'case', total: c.passed + c.failed + c.skipped + c.todo + c.cancelled, ...c };
}
