// @bizcity-layer P core
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 10:10 PM Johnny Chu - Chu Hoàng Anh] DT-UI-5 (docs/ui/DUAL-TRUST.md D-DT-10, t05) — action CHỈ ĐỌC `core.setup.receipt`: biên nhận thiết lập của app = thành phần đã bật (modules.lock.json), lần duyệt đặc tả gần nhất (approval.json), khuôn đã dùng (bizcity.template.lock.json).
//   Lõi KHÔNG biết app để tệp ở đâu: app khai ba hàm đọc bằng registerSetupSources; lõi chuẩn hoá và chỉ trả những trường an toàn.
//   Không bao giờ trả: nội dung đặc tả đã duyệt (`spec`), đường dẫn, giá trị tham số của khuôn. Không tự sinh mã duyệt: không có approval.json ⇒ "chưa có lần duyệt nào" (D-DT-10).
import { z } from 'zod';
import { defineAction } from './actions.js';
import { redact } from './trust-summary.js';

/**
 * Function an app supplies to read one setup file (sync or async); `null` / `undefined` means missing.
 * @bizcity-role CTR TRS
 */
export type SetupSource = () => unknown | Promise<unknown>;
/**
 * App-provided readers for the three setup files: `approval`, `modules` and `template`.
 * @bizcity-role CTR TRS
 */
export interface SetupSources { approval?: SetupSource; modules?: SetupSource; template?: SetupSource }

let sources: SetupSources = {};
/**
 * App khai nơi đọc ba tệp. Gọi lại = thay toàn bộ (mỗi app một bộ).
 * @bizcity-role TRS
 */
export function registerSetupSources(s: SetupSources): void { sources = { ...s }; }
/**
 * Clear the registered setup sources.
 * @bizcity-role TST
 */
export function resetSetupSources(): void { sources = {}; }

const str = (v: unknown, max = 200): string | undefined => (typeof v === 'string' && v.trim() ? redact(v.trim()).slice(0, max) : undefined);
const iso = (v: unknown): string | undefined => { const s = str(v, 40); return s && !Number.isNaN(Date.parse(s)) ? s : undefined; };
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Gọi một nguồn; ném lỗi hay trả lạ ⇒ 'unavailable' (không đoán, không chép nội dung lỗi). */
async function read(src: SetupSource | undefined): Promise<{ state: 'missing' | 'unavailable' | 'ok'; value?: unknown }> {
  if (!src) return { state: 'missing' };
  try {
    const v = await src();
    return v == null ? { state: 'missing' } : { state: 'ok', value: v };
  } catch { return { state: 'unavailable' }; }
}

const Approval = z.object({
  state: z.enum(['recorded', 'none', 'unavailable']),
  count: z.number().int().nonnegative(),
  revision: z.number().int().optional(), approvedBy: z.string().optional(), approvedAt: z.string().optional(), specHash: z.string().optional(), note: z.string().optional(),
});
const Mod = z.object({ key: z.string(), id: z.string().optional(), version: z.string().optional(), hash: z.string().optional(), installedBy: z.string().optional(), installedAt: z.string().optional() });
const Template = z.object({
  state: z.enum(['recorded', 'none', 'unavailable']),
  template: z.string().optional(), version: z.string().optional(), digest: z.string().optional(), core: z.string().optional(), source: z.string().optional(), createdAt: z.string().optional(), createdBy: z.string().optional(),
});
const Output = z.object({
  approval: Approval,
  modules: z.object({ state: z.enum(['recorded', 'none', 'unavailable']), items: z.array(Mod) }),
  template: Template,
});
/**
 * App setup receipt: latest spec approval (state, count, revision, approver), enabled modules and the template used, each with `recorded` / `none` / `unavailable` state.
 * @bizcity-role CTR TRS
 */
export type SetupReceipt = z.infer<typeof Output>;

/**
 * Read the registered setup sources and normalize them into a redacted `SetupReceipt`; a reader that throws or returns an unexpected shape yields `unavailable`.
 * @bizcity-role TRS
 */
export async function buildSetupReceipt(s: SetupSources = sources): Promise<SetupReceipt> {
  const a = await read(s.approval);
  let approval: SetupReceipt['approval'] = { state: a.state === 'unavailable' ? 'unavailable' : 'none', count: 0 };
  if (a.state === 'ok') {
    const list = Array.isArray(rec(a.value)?.approvals) ? (rec(a.value)!.approvals as unknown[]) : null;
    if (!list) approval = { state: 'unavailable', count: 0 };
    else {
      const last = rec(list.at(-1));
      approval = last
        ? { state: 'recorded', count: list.length, revision: Number.isInteger(last.revision) ? (last.revision as number) : undefined, approvedBy: str(last.approvedBy), approvedAt: iso(last.approvedAt), specHash: str(last.specHash, 80), note: str(last.note, 300) }
        : { state: 'none', count: 0 };
    }
  }

  const m = await read(s.modules);
  let modules: SetupReceipt['modules'] = { state: m.state === 'unavailable' ? 'unavailable' : 'none', items: [] };
  if (m.state === 'ok') {
    const list = Array.isArray(rec(m.value)?.modules) ? (rec(m.value)!.modules as unknown[]) : null;
    if (!list) modules = { state: 'unavailable', items: [] };
    else {
      const items = list.map(rec).filter((x): x is Record<string, unknown> => !!x && typeof x.key === 'string')
        .map((x) => ({ key: str(x.key, 80)!, id: str(x.id, 120), version: str(x.version, 40), hash: str(x.hash, 90), installedBy: str(x.installedBy), installedAt: iso(x.installedAt) }));
      modules = { state: items.length ? 'recorded' : 'none', items };
    }
  }

  const t = await read(s.template);
  let template: SetupReceipt['template'] = { state: t.state === 'unavailable' ? 'unavailable' : 'none' };
  if (t.state === 'ok') {
    const v = rec(t.value);
    template = v && typeof v.template === 'string'
      ? { state: 'recorded', template: str(v.template, 80), version: str(v.version, 40), digest: str(v.digest, 90), core: str(v.core, 40), source: str(v.source, 120), createdAt: iso(v.createdAt), createdBy: str(v.createdBy) }
      : { state: 'unavailable' };
  }
  return { approval, modules, template };
}

/**
 * Read-only action `core.setup.receipt` (GET `/api/v1/setup/receipt`, MCP-readable) returning `buildSetupReceipt()`.
 * @bizcity-role TRS
 */
export const setupReceiptAction = defineAction({
  id: 'core.setup.receipt', title: 'Biên nhận thiết lập của app', permission: 'conformance:read', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: Output,
  expose: { http: { method: 'GET', path: '/api/v1/setup/receipt' }, mcp: true, ai: 'read' },
  async handler() { return buildSetupReceipt(); },
});

/**
 * Actions of the setup receipt feature (currently only `setupReceiptAction`) for the app to mount.
 * @bizcity-role TRS
 */
export const SETUP_ACTIONS = [setupReceiptAction];
