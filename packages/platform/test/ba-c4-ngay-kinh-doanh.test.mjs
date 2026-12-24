// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// BA-C4 (ADR-0024 amendment 2, L-232) — BA-04 / AC04: the business day of a place follows its own time zone and cut-off. Invented data.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const W = await world('oc_t_bac4');
const { db } = await import('../dist/db/client.js');
const A = await import('../dist/core/actions.js');
const G = await import('../dist/core/workspace/registry.js');
const S = await import('../dist/core/workspace/seats.js');
const X = await import('../dist/entity/workspace.js');
const C = await import('../dist/entity/collab.js');
const K = await import('../dist/core/workspace/calendar.js').catch(() => ({}));
const { providePort } = await import('../dist/core/ports.js');
const { defineMessages } = await import('../dist/core/i18n.js');

const VN = 'Asia/Ho_Chi_Minh', at = (s) => new Date(`${s}+07:00`), key = (p) => `${p.type}:${p.id ?? ''}`;
let rules = {}, down = false, asked = [], lead, chief, keeper, lead7, k80, loads = 0, n = 0;
providePort({ name: 'workspace-calendar' }, () => ({ rules: async (places, when) => { asked.push([places.map(key), when.toISOString()]); if (down) throw new Error('settings offline'); return places.map((p) => { const r = rules[key(p)]; return (typeof r === 'function' ? r(when) : r) ?? null; }); } }));
defineMessages('bac', { vi: { 'd.day': 'Chốt ngày', 'k.desk': 'Bàn', 'b.fig': 'Số' } });
G.defineDuty({ type: 'bac.close-day', ruleVersion: 1, titleKey: 'bac:d.day', seatRole: 'lead', escalateRole: 'chief', permission: 'wst:read', signPermission: 'wst:sign',
  expected: async () => [{ place: { type: 'branch', id: '7' }, step: 'close' }, { place: { type: 'branch', id: '8' }, step: 'close' }, { place: { type: 'branch', id: '7' }, step: 'receive', dueAt: '2026-12-10T03:00:00.000Z' }],
  check: async () => ({ result: 'match', madeBy: ['user:90'], sources: [{ key: 's', state: 'complete', asOf: '2026-12-20T10:00:00Z', expected: 1, actual: 1 }] }) });
G.defineWorkspaceSource({ key: 'bac.fig', load: async (c) => { loads++; return { figures: [{ key: 'day', labelKey: 'bac:b.fig', value: '1', unit: 'count' }], rows: [{ day: c.businessDate }], sources: [] }; } });
G.defineDesk({ key: 'bac.lead', version: 1, titleKey: 'bac:k.desk', roles: ['lead'], places: ['branch'], blocks: [{ key: 'fig', kind: 'figures', titleKey: 'bac:b.fig', permission: 'wst:read', source: 'bac.fig' }] });

const act = (def, input, id, { perms = [], role = 'staff' } = {}) => A.runAction(def, input, { auth: W.auth(id, W.t1, role, perms), requestId: `bac-${++n}`, idempotencyKey: `bac-key-${String(n).padStart(6, '0')}` }).then((r) => r.data);
const boss = (def, input = {}) => act(def, input, 1, { perms: ['documents:write', 'users:write'], role: 'owner' });
const open = (id, seat, now, more = {}) => S.openWorkspace(db, W.auth(id), { seat, now, ...more });
const dayAt = async (id, seat, now) => (await open(id, seat, now)).businessDate;
/** A rule whose business day is always "yesterday" there: local time is about noon, the day starts at 23:59. */
const behind = () => { const h = new Date().getUTCHours(), o = 12 - h; return { timeZone: o === 0 ? 'Etc/GMT' : `Etc/GMT${o > 0 ? '-' : '+'}${Math.abs(o)}`, cutoff: '23:59' }; };
const noonDay = () => { const h = new Date().getUTCHours(); return new Date(Date.now() + (12 - h) * 3_600_000 - 86_400_000).toISOString().slice(0, 10); };
const tasks = async () => (await W.c.query("SELECT t.*, d.place_id, d.step, d.business_date::text AS day FROM entity_tasks t JOIN workspace_duties d ON d.id = t.duty_id ORDER BY t.id")).rows;
const one = (rows, day, place, step = 'close') => rows.find((r) => r.day === day && String(r.place_id) === place && r.step === step);

before(async () => {
  if (!W.url) return;
  lead = await W.role('lead', ['wst:read', 'wst:sign']); chief = await W.role('chief', ['wst:read']); keeper = await W.role('keeper', ['wst:read']);
  for (let i = 1; i <= 7; i++) await W.user(i, i === 1 ? 'owner' : 'staff');
  lead7 = `tenant:${lead}@branch:7`; k80 = `tenant:${keeper}@warehouse:80`;
  // [2026-12-24 04:18 PM Johnny Chu - Chu Hoàng Anh] L-242 — các ca AC04 mở bàn ở giờ cố định 2026-12-21/22; ghế mặc định hiệu lực từ ngày chạy test ⇒ từ 2026-12-23 mọi giờ đó là "ghế chưa tới" (quả bom giờ). Ghế hiệu lực từ trước mọi giờ được dùng.
  const day = '2026-01-01';
  await W.give(5, lead, 'branch', 7, { day }); await W.give(5, lead, 'branch', 7, { purpose: 'approve', day }); await W.give(2, keeper, 'warehouse', 80, { day }); await W.give(7, chief, 'org_unit', 1, { day });
  await W.give(6, lead, 'branch', 7, { day }); await W.give(6, keeper, 'warehouse', 80, { day });
});
after(async () => { await W.c?.end(); await db.destroy(); });
beforeEach(() => { rules = {}; down = false; asked = []; });

test('AC04 a shift from 22:00 to 02:00 at a store that closes its day at 04:00 is one business day', { skip }, async () => {
  rules = { 'branch:7': { timeZone: VN, cutoff: '04:00' }, 'warehouse:80': { timeZone: VN, cutoff: '00:00' } };
  assert.deepEqual([await dayAt(5, lead7, at('2026-12-21T22:00:00')), await dayAt(5, lead7, at('2026-12-22T02:00:00')), await dayAt(5, lead7, at('2026-12-22T03:59:59')), await dayAt(5, lead7, at('2026-12-22T04:00:00'))],
    ['2026-12-21', '2026-12-21', '2026-12-21', '2026-12-22']);
  assert.equal(await dayAt(2, k80, at('2026-12-22T02:00:00')), '2026-12-22', 'another place keeps its own day');
  assert.deepEqual([await dayAt(6, lead7, at('2026-12-22T02:00:00')), await dayAt(6, k80, at('2026-12-22T02:00:00'))], ['2026-12-21', '2026-12-22'], 'the day follows the chosen seat');
  assert.equal((await open(5, lead7, at('2026-12-22T02:00:00'), { businessDate: '2026-11-30' })).businessDate, '2026-11-30', 'a day that was asked for is kept');
});
test('AC04 the context says which calendar was applied, and two days never share a context', { skip }, async () => {
  rules = { 'branch:7': { timeZone: VN, cutoff: '04:00', version: 'store-7/2' } };
  const night = S.contextOf(await open(5, lead7, at('2026-12-22T02:00:00'))), morning = S.contextOf(await open(5, lead7, at('2026-12-22T05:00:00')));
  assert.deepEqual(night.calendar, { state: 'place', timeZone: VN, cutoff: '04:00', version: 'store-7/2' }); assert.notEqual(night.contextId, morning.contextId);
});
test('the actions use it: opened desk and block answer for the day of the place, also when the only seat is chosen for the person', { skip }, async () => {
  rules = { 'branch:7': behind() }; const want = noonDay();
  assert.equal((await act(X.workspaceOpenAction, { seat: lead7 }, 5)).context.businessDate, want);
  assert.equal((await act(X.workspaceOpenAction, {}, 5)).context.businessDate, want);
  const b = await act(X.workspaceBlockAction, { block: 'fig', seat: lead7 }, 5); assert.deepEqual([b.state, b.context.businessDate, b.rows], ['ok', want, [{ day: want }]]);
});
test('a calendar that cannot answer is said, never replaced by a guessed day', { skip }, async () => {
  for (const [what, r, off] of [['offline', {}, true], ['no answer for the place', {}, false], ['bad cut-off', { 'branch:7': { timeZone: VN, cutoff: '4h' } }, false], ['bad zone', { 'branch:7': { timeZone: 'Mars/Base', cutoff: '04:00' } }, false]]) {
    rules = r; down = off; loads = 0;
    const o = await act(X.workspaceOpenAction, { seat: lead7 }, 5); assert.equal(o.context.calendar?.state, 'unknown', what); assert.equal(o.desk.state, 'ok', 'the desk still opens');
    const b = await act(X.workspaceBlockAction, { block: 'fig', seat: lead7 }, 5); assert.deepEqual([b.state, b.reason, b.figures, loads], ['source_failed', 'WS-CALENDAR-UNAVAILABLE', [], 0], what);
    assert.equal((await act(X.workspaceBlockAction, { block: 'fig', seat: lead7, businessDate: '2026-12-20' }, 5)).state, 'ok', 'a named day needs no calendar');
  }
  down = true; assert.equal(await W.reason(boss(X.workspaceCoverageAction)), 'WS-CALENDAR-UNAVAILABLE'); assert.ok(await boss(X.workspaceCoverageAction, { businessDate: '2026-12-20' }));
});
test('BA-04 a duty without its own hour is due when the business day of its place ends; its own hour is kept', { skip }, async () => {
  rules = { 'branch:7': { timeZone: VN, cutoff: '04:00' } }; // store 8: no answer
  const out = await boss(X.dutySyncAction, { businessDate: '2026-12-10' }); assert.deepEqual([out.created, out.withoutCalendar], [3, 1]);
  let r = await tasks(); const iso = (x) => x && new Date(x).toISOString();
  assert.equal(iso(one(r, '2026-12-10', '7').due_at), at('2026-12-11T04:00:00').toISOString()); assert.equal(iso(one(r, '2026-12-10', '7', 'receive').due_at), '2026-12-10T03:00:00.000Z'); assert.equal(one(r, '2026-12-10', '8').due_at, null);
  // Moving the cut-off later does not move a due time already given, nor create the day again; the place that could not answer gets its due time now.
  rules = { 'branch:7': { timeZone: VN, cutoff: '06:00' }, 'branch:8': { timeZone: VN, cutoff: '00:00' } };
  const again = await boss(X.dutySyncAction, { businessDate: '2026-12-10' }); assert.deepEqual([again.created, again.existing, again.withoutCalendar], [0, 3, 0]);
  r = await tasks(); assert.equal(r.length, 3); assert.equal(iso(one(r, '2026-12-10', '7').due_at), at('2026-12-11T04:00:00').toISOString()); assert.equal(iso(one(r, '2026-12-10', '8').due_at), at('2026-12-11T00:00:00').toISOString());
});
test('BA-04 work of a day that has not ended there is neither overdue nor moved up', { skip }, async () => {
  const rule = behind(), day = noonDay(); rules = { 'branch:7': rule, 'branch:8': rule };
  await boss(X.dutySyncAction, { businessDate: day }); const t = String(one(await tasks(), day, '7').id);
  assert.equal((await act(X.workspaceQueueAction, {}, 5)).items.find((x) => x.taskId === t).overdue, false);
  await boss(C.taskEscalateAction); assert.equal(one(await tasks(), day, '7').escalated_at, null, 'not moved up before the day ends');
  assert.ok(one(await tasks(), '2026-12-10', '7', 'receive').escalated_at, 'while what is really late did move');
});
test('AC04 a signed day stays that day when the cut-off changes afterwards', { skip }, async () => {
  const d = one(await tasks(), '2026-12-10', '7'), id = String(d.duty_id);
  rules = { 'branch:7': { timeZone: VN, cutoff: '04:00' } }; const v = await act(X.dutyCheckAction, { id, seat: lead7 }, 5);
  await act(X.dutySignAction, { id, seat: lead7, revision: v.run.revision }, 5);
  rules = { 'branch:7': { timeZone: 'Asia/Tokyo', cutoff: '12:00' } }; const o = await act(X.dutyGetAction, { id, seat: lead7 }, 5);
  assert.deepEqual([o.identity.businessDate, o.state], ['2026-12-10', 'signed']);
});
test('a module stamps its records with the same rule, using the calendar in force at the moment of the event', { skip }, async () => {
  rules = { 'branch:7': (when) => (when < at('2026-12-22T00:00:00') ? { timeZone: VN, cutoff: '00:00' } : { timeZone: VN, cutoff: '04:00' }) };
  const seven = { type: 'branch', id: '7' }, stamp = (s) => K.placeDay(db, W.t1, seven, at(s));
  assert.deepEqual([await stamp('2026-12-21T02:00:00'), await stamp('2026-12-23T02:00:00')], ['2026-12-21', '2026-12-22']);
  down = true; assert.equal(await W.reason(stamp('2026-12-23T02:00:00')), 'WS-CALENDAR-UNAVAILABLE');
});
test('pure rule: zones, clock changes and the end of a day', () => {
  const L = { timeZone: 'Europe/London', cutoff: '04:00' };
  assert.equal(K.businessDayOf(L, new Date('2026-07-02T02:30:00Z')), '2026-07-01'); assert.equal(K.businessDayOf(L, new Date('2026-07-02T03:00:00Z')), '2026-07-02');
  const hours = (r, d, e) => (K.businessDayStart(r, e) - K.businessDayStart(r, d)) / 3_600_000;
  assert.equal(hours(L, '2026-03-28', '2026-03-29'), 23, 'clocks go forward'); assert.equal(hours(L, '2026-10-24', '2026-10-25'), 25, 'clocks go back');
  assert.equal(K.businessDayStart({ timeZone: 'Asia/Kolkata', cutoff: '04:00' }, '2027-01-01').toISOString(), '2026-12-31T22:30:00.000Z');
  assert.equal(K.businessDayOf({ timeZone: VN, cutoff: '00:00' }, new Date('2026-12-31T17:00:00Z')), '2027-01-01');
  for (const zone of ['Asia/Ho_Chi_Minh', 'America/New_York', 'Europe/London', 'Australia/Lord_Howe']) for (const cutoff of ['00:00', '01:30', '02:30', '04:00']) for (let d = Date.UTC(2026, 0, 1); d < Date.UTC(2027, 0, 1); d += 86_400_000) {
    const day = new Date(d).toISOString().slice(0, 10), s = K.businessDayStart({ timeZone: zone, cutoff }, day);
    assert.deepEqual([K.businessDayOf({ timeZone: zone, cutoff }, s), K.businessDayOf({ timeZone: zone, cutoff }, new Date(s - 1)) < day], [day, true], `${zone} ${cutoff} ${day}`);
  }
});
