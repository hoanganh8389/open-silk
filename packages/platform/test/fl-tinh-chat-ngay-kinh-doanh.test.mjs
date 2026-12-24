// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-24 04:23 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP L-232 — test tính chất có hạt giống: hạn của nghĩa vụ không khai giờ = lúc ngày kinh doanh của NƠI ĐÓ kết thúc, với múi giờ và giờ cắt ngẫu nhiên
//   (giờ mùa hè, lệch nửa giờ / 45 phút, qua đường đổi ngày). Lời giải đối chiếu độc lập: tính bằng Intl.DateTimeFormat + tìm theo phút, KHÔNG gọi mã lịch của lõi.
//   FL_SEED (mặc định 20261224) · FL_CASES (mặc định 40) · chạy lại: FL_SEED=<hạt> node --test test/fl-tinh-chat-ngay-kinh-doanh.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const SEED = Number(process.env.FL_SEED ?? 20261224), CASES = Number(process.env.FL_CASES ?? 40);
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
const replay = (prop, i) => `chạy lại: FL_SEED=${SEED} node --test test/fl-tinh-chat-ngay-kinh-doanh.test.mjs (tính chất ${prop}, ca ${i})`;

// ---- lời giải đối chiếu độc lập ----
const ZONES = ['Asia/Ho_Chi_Minh', 'Europe/London', 'America/New_York', 'Australia/Lord_Howe', 'Asia/Kolkata', 'Asia/Kathmandu', 'Pacific/Chatham', 'Pacific/Honolulu', 'Pacific/Kiritimati', 'America/St_Johns', 'Europe/Berlin', 'America/Sao_Paulo'];
const fmt = new Map();
/** Ngày + phút trong ngày theo đồng hồ treo tường của múi giờ, tại một thời điểm. */
function wall(zone, t) {
  if (!fmt.has(zone)) fmt.set(zone, new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  const p = Object.fromEntries(fmt.get(zone).formatToParts(t).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
const addDays = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
/** Ngày kinh doanh tại thời điểm t: trước giờ cắt thì còn thuộc ngày hôm trước. */
const dayOf = (rule, t) => { const w = wall(rule.timeZone, t), [h, m] = rule.cutoff.split(':').map(Number); return w.min < h * 60 + m ? addDays(w.date, -1) : w.date; };
/** Thời điểm đầu tiên (theo phút) mà ngày kinh doanh đã sang sau `date`: lúc ngày `date` kết thúc. */
function dayEndOracle(rule, date) {
  let lo = Date.parse(`${date}T00:00:00Z`) - 2 * 86_400_000, hi = Date.parse(`${date}T00:00:00Z`) + 3 * 86_400_000; // lo: còn trong/ trước ngày; hi: đã qua ngày
  while (hi - lo > 60_000) { const mid = lo + Math.floor((hi - lo) / 120_000) * 60_000; if (dayOf(rule, new Date(mid)) > date) hi = mid; else lo = mid; }
  return new Date(hi);
}

const W = await world('oc_t_flc4');
const { db } = await import('../dist/db/client.js');
const A = await import('../dist/core/actions.js');
const G = await import('../dist/core/workspace/registry.js');
const X = await import('../dist/entity/workspace.js');
const C = await import('../dist/entity/collab.js');
const { providePort } = await import('../dist/core/ports.js');
const { defineMessages } = await import('../dist/core/i18n.js');

let rules = {};
providePort({ name: 'workspace-calendar' }, () => ({ rules: async (places) => places.map((p) => rules[`${p.type}:${p.id ?? ''}`] ?? null) }));
defineMessages('flc', { vi: { 'd.day': 'Chốt ngày' } });
const base = { ruleVersion: 1, titleKey: 'flc:d.day', seatRole: 'lead', escalateRole: 'chief', permission: 'wst:read', signPermission: 'wst:sign', check: async () => ({ result: 'match', sources: [] }) };
G.defineDuty({ ...base, type: 'flc.far', expected: async () => [{ place: { type: 'branch', id: '7' } }] });
G.defineDuty({ ...base, type: 'flc.now', expected: async () => [{ place: { type: 'branch', id: '8' } }] });

let n = 0;
const boss = (def, input = {}) => A.runAction(def, input, { auth: W.auth(1, W.t1, 'owner', ['documents:write', 'users:write']), requestId: `flc-${++n}`, idempotencyKey: `flc-key-${String(n).padStart(6, '0')}` }).then((r) => r.data);
const taskOf = async (type, date) => (await W.c.query('SELECT t.* FROM entity_tasks t JOIN workspace_duties d ON d.id = t.duty_id WHERE d.duty_type = $1 AND d.business_date = $2', [type, date])).rows[0];
const ruleOf = (r) => ({ timeZone: pick(r, ZONES), cutoff: `${String(int(r, 0, 5)).padStart(2, '0')}:${pick(r, ['00', '15', '30', '45'])}` });

before(async () => {
  if (!W.url) return;
  const day = '2026-01-01', lead = await W.role('lead', ['wst:read', 'wst:sign']), chief = await W.role('chief', ['wst:read']);
  for (let i = 1; i <= 6; i++) await W.user(i, i === 1 ? 'owner' : 'staff');
  await W.give(5, lead, 'branch', 7, { day }); await W.give(5, lead, 'branch', 8, { day }); await W.give(6, chief, 'tenant', null, { day });
});
after(async () => { await W.c?.end(); await db.destroy(); });

test('P-L232a a duty without its own hour is due exactly when the business day of its place ends, in any zone and cut-off (L-232)', { skip, timeout: 300_000 }, async (tc) => {
  const r = rng(SEED + 232_000), used = new Set(), seen = new Set();
  for (let c = 0; c < CASES; c++) {
    let date; do date = addDays('2029-01-01', int(r, 0, 3 * 365)); while (used.has(date)); used.add(date); // ngày xa, không trùng: hạn đã ghi không bị dời
    const rule = ruleOf(r); rules = { 'branch:7': rule }; seen.add(rule.timeZone);
    await boss(X.dutySyncAction, { businessDate: date });
    const t = await taskOf('flc.far', date);
    assert.ok(t, `không lập được việc cho ngày ${date} — ${replay('P-L232a', c)}`);
    assert.equal(t.due_at && new Date(t.due_at).toISOString(), dayEndOracle(rule, date).toISOString(), `${rule.timeZone} giờ cắt ${rule.cutoff}, ngày ${date}: hạn phải là lúc ngày đó kết thúc tại nơi đó — ${replay('P-L232a', c)}`);
  }
  tc.diagnostic(`hạt ${SEED}: ${CASES} ca · ${seen.size} múi giờ`);
});

test('P-L232b today\'s work at a place is neither overdue nor moved up; yesterday\'s is (L-232)', { skip }, async (tc) => {
  const r = rng(SEED + 232_500), rule = ruleOf(r), now = new Date(), today = dayOf(rule, now), yesterday = addDays(today, -1);
  const margin = (dayEndOracle(rule, today) - now) / 60_000;
  if (margin < 3) { tc.skip(`còn ${margin.toFixed(1)} phút là hết ngày ${today} tại ${rule.timeZone}: chạy lại sau vài phút`); return; }
  rules = { 'branch:8': rule };
  for (const d of [yesterday, today]) await boss(X.dutySyncAction, { businessDate: d });
  await boss(C.taskEscalateAction);
  const [y, t] = [await taskOf('flc.now', yesterday), await taskOf('flc.now', today)];
  assert.equal(t.escalated_at, null, `${rule.timeZone} giờ cắt ${rule.cutoff}: việc của ngày ${today} chưa hết mà đã chuyển lên — ${replay('P-L232b', 0)}`);
  assert.ok(y.escalated_at, `${rule.timeZone} giờ cắt ${rule.cutoff}: việc của ngày ${yesterday} đã hết mà chưa chuyển lên — ${replay('P-L232b', 0)}`);
  tc.diagnostic(`hạt ${SEED}: ${rule.timeZone} ${rule.cutoff} · hôm nay ${today}`);
});
