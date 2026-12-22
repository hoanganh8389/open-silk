// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// WSF-1 (ADR-0024) — the browser side of a seat (F05), and what the components draw for each state (F07). Simulated server: requests are answered by hand, in any order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const M = await import('../dist/workspace-model.js');
const V = await import('../dist/workspace.js');
const { I18nProvider } = await import('../dist/i18n.js');
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const { WORKSPACE_REASONS, WORKSPACE_FIXTURES: F, WORKSPACE_SEAT_HEADER } = await import('../../contracts/dist/index.js');

const seat = (id, over = {}) => ({ id, roleLabel: id, placeCode: null, place: { type: 'tenant' }, selectable: true, reason: null, validTo: null, purposes: ['operate'], ...over });
const block = (key, over = {}) => ({ key, kind: 'figures', titleKey: 'x:t', collapsible: false, duty: null, screens: [], masked: [], state: 'ok', reason: null, ...over });
const frame = (blocks = [block('sales')]) => ({ state: 'ok', reason: null, candidates: [], key: 'x.desk', titleKey: 'x:desk', blocks });
const opened = (current, over = {}) => ({ context: { contextId: `ctx-${current}`, seatId: current, seatEndsAt: null, asOf: '2026-12-21T10:00:00Z', ...over.context }, seats: [seat('A'), seat('B')], current, issue: null, desk: frame(), ...over.top });
const answer = (current, value, ctx = `ctx-${current}`) => ({ context: { contextId: ctx, seatId: current }, state: 'ok', figures: [{ key: 'total', labelKey: 'x:total', value, unit: 'money' }], rows: [], sources: [], sourceState: 'complete', masked: [], refs: [] });
const refusal = (reason, status = 403) => Object.assign(new Error(reason), { code: 'FORBIDDEN', status, details: { reason } });
const tick = () => new Promise((ok) => setImmediate(ok));
/** Every request waits until the test answers it. */
function world(opts = {}) {
  const sent = [], timers = [];
  const s = M.createWorkspaceSession((action, input, o) => new Promise((ok, no) => { sent.push({ action, input, ...o, ok: async (v) => { ok(v); await tick(); }, no: async (e) => { no(e); await tick(); } }); }),
    { timers: { set: (fn, ms) => { const t = { fn, ms, on: true }; timers.push(t); return t; }, clear: (t) => { t.on = false; } }, ...opts });
  const last = (action) => sent.filter((x) => x.action === action).at(-1);
  return { s, sent, timers, last, start: async (over) => { void s.setUser('1'); await tick(); await last('core.workspace.open').ok(opened('A', over)); } };
}

test('F05 switching seat: screen cleared before the request, open requests ended, a late answer of the old seat dropped', async () => {
  const w = world(); await w.start(); let wiped = 0; w.s.onWipe(() => { wiped += 1; });
  void w.s.loadBlock('sales'); await tick(); await w.last('core.workspace.block').ok(answer('A', '100')); assert.equal(w.s.getState().blocks.sales.result.figures[0].value, '100');
  void w.s.loadBlock('sales'); await tick(); const late = w.last('core.workspace.block');
  void w.s.switchSeat('B', 'till-1'); assert.deepEqual([w.s.getState().blocks, w.s.getState().desk, w.s.getState().seats, wiped, late.signal.aborted], [{}, null, [], 1, true], 'before any answer');
  await tick(); assert.deepEqual(w.last('core.workspace.switch').input, { seat: 'B', machine: 'till-1' }); await w.last('core.workspace.switch').ok({}); await w.last('core.workspace.open').ok(opened('B'));
  await late.ok(answer('A', '100')); assert.deepEqual([w.s.getState().current, w.s.getState().blocks], ['B', {}], 'the answer of seat A does not come back');
});
test('F05 switching twice quickly: the last choice wins whatever order the answers come in', async () => {
  const w = world(); await w.start(); void w.s.switchSeat('B'); await tick(); const first = w.last('core.workspace.switch'); void w.s.switchSeat('A'); await tick();
  await w.last('core.workspace.switch').ok({}); await w.last('core.workspace.open').ok(opened('A')); const n = w.sent.length; await first.ok({}); assert.equal(w.sent.length, n, 'the earlier switch asks nothing more'); assert.equal(w.s.getState().current, 'A');
});
test('F05 the seat ends while the card is open: wiped at the server time, or at the first refusal', async () => {
  const w = world(); await w.start({ context: { seatEndsAt: '2026-12-21T10:30:00Z' } }); assert.equal(w.timers.at(-1).ms, 30 * 60_000 + 250);
  const card = w.s.handle(); void w.s.loadBlock('sales'); await tick(); await w.last('core.workspace.block').ok(answer('A', '100'));
  w.timers.at(-1).fn(); assert.deepEqual([w.s.getState().blocks, card.live], [{}, false]); await tick(); await w.last('core.workspace.open').ok(opened(null, { top: { issue: 'WS-SEAT-EXPIRED', desk: { ...frame([]), state: 'no_seat' } } }));
  assert.equal(w.s.getState().issue, 'WS-SEAT-EXPIRED');
  const x = world(); await x.start(); void x.s.loadBlock('sales'); await tick(); await x.last('core.workspace.block').ok(answer('A', '100')); const p = x.s.read('core.workspace.queue').catch((e) => e); await tick();
  await x.last('core.workspace.queue').no(refusal('WS-SEAT-REVOKED')); await p; assert.deepEqual([x.s.getState().blocks, x.s.getState().phase], [{}, 'loading']);
});
test('F05 a very long seat is watched day by day, not with one timer the browser cannot hold', async () => {
  const w = world(); await w.start({ context: { seatEndsAt: '2026-12-24T10:00:00Z' } }); const day = 86_400_000; assert.equal(w.timers.at(-1).ms, day);
  const epoch = w.s.getState().epoch; w.timers.at(-1).fn(); assert.equal(w.timers.at(-1).ms, day); w.timers.at(-1).fn(); assert.equal(w.timers.at(-1).ms, day + 250); assert.equal(w.s.getState().epoch, epoch);
  w.timers.at(-1).fn(); assert.equal(w.s.getState().epoch, epoch + 1);
});
test('F05 another person on the same machine: nothing of the first one is left, not even an answer on its way', async () => {
  const w = world(); await w.start(); void w.s.loadBlock('sales'); await tick(); const late = w.last('core.workspace.block'); const mine = w.s.handle();
  void w.s.setUser('2'); assert.deepEqual([w.s.getState().userId, w.s.getState().seats, w.s.getState().blocks], ['2', [], {}]); await late.ok(answer('A', '100')); assert.deepEqual(w.s.getState().blocks, {});
  await assert.rejects(mine.run('core.duty.sign', {}), (e) => M.reasonOf(e) === 'WS-SEAT-CHANGED'); assert.equal(w.last('core.duty.sign'), undefined, 'not sent at all');
  void w.s.setUser(null); assert.deepEqual([w.s.getState().phase, w.s.getState().seats], ['idle', []]);
});
test('rights, unit tree or day changed under the same seat: the answer is dropped and the desk opened again', async () => {
  const w = world(); await w.start(); void w.s.loadBlock('sales'); await tick(); const n = w.sent.filter((x) => x.action === 'core.workspace.open').length; await w.last('core.workspace.block').ok(answer('A', '100', 'ctx-other'));
  assert.deepEqual([w.s.getState().blocks, w.sent.filter((x) => x.action === 'core.workspace.open').length], [{}, n + 1]);
});
test('a failed block is an error, not a zero; a refused switch keeps the message', async () => {
  const w = world(); await w.start(); void w.s.loadBlock('sales'); await tick(); await w.last('core.workspace.block').no(refusal(null, 500)); const b = w.s.getState().blocks.sales; assert.deepEqual([b.phase, b.result, M.blockMessageKey(b)], ['error', null, 'ws.state.failed']);
  void w.s.switchSeat('B'); await tick(); await w.last('core.workspace.switch').no(refusal('WS-SEAT-UPCOMING')); await w.last('core.workspace.open').ok(opened('A')); assert.deepEqual([w.s.getState().current, M.reasonOf(w.s.getState().error)], ['A', 'WS-SEAT-UPCOMING']);
});
test('HTTP transport: seat header, abort signal, caller key; the header name is the contract', async () => {
  const seen = []; const tr = M.workspaceTransport({}, { base: 'http://x', headers: () => ({ authorization: 'Bearer t' }), fetch: async (u, i) => { seen.push([u, i]); return { ok: true, status: 200, json: async () => ({ ok: true, data: 1 }) }; } }); const c = new AbortController();
  await tr('core.duty.sign', { id: '5', seat: 'A', revision: 2 }, { seat: 'A', signal: c.signal, idempotencyKey: 'key-000001' }); const [u, i] = seen[0];
  assert.deepEqual([u, i.headers[WORKSPACE_SEAT_HEADER], i.headers['idempotency-key'], i.headers.authorization, i.signal, JSON.parse(i.body)], ['http://x/api/v1/workspace/duties/5/sign', 'A', 'key-000001', 'Bearer t', c.signal, { seat: 'A', revision: 2 }]);
});

const html = (el, locale = 'vi') => renderToStaticMarkup(h(I18nProvider, { locale }, el)).replace(/<!-- -->/g, '');
const fixed = (state) => { const s = { epoch: 1, phase: 'ready', userId: '1', seats: F.seats.expired, current: 'A', issue: null, desk: null, context: null, blocks: {}, error: null, ...state }; return { getState: () => s, subscribe: () => () => {}, handle: () => ({ seat: 'A', live: true, run: async () => {} }) }; };
test('desk: every block state has its own words; no figure is drawn for a failure; unknown is not 0', () => {
  const blocks = ['forbidden', 'scope_unknown', 'source_missing'].map((state) => block(state, { state, reason: 'WS-NOT-ALLOWED' })), data = { ok: { ...F.blocks.ok, figures: [...F.blocks.ok.figures, { key: 'n', labelKey: 'x:n', value: null, unit: 'count' }] }, failed: F.blocks.sourceFailed };
  const out = html(h(V.WorkspaceDesk, { session: fixed({ desk: frame([...blocks, block('ok'), block('failed'), block('wait')]), blocks: Object.fromEntries(Object.entries(data).map(([k, result]) => [k, { phase: 'ready', result, error: null }])) }) }));
  const vi = SHELL_MESSAGES.vi; for (const k of ['forbidden', 'scope_unknown', 'source_missing', 'source_failed']) assert.ok(out.includes(vi[`ws.state.${k}`]), k); assert.ok(out.includes(vi['state.loading']));
  assert.equal((out.match(/<dl/g) ?? []).length, 1, 'only the block that answered has figures'); assert.match(out, /<dd>0<\/dd>/); assert.ok(out.includes(vi['ws.unknown_value']));
  assert.match(out, /<option value="keeper@warehouse:70" disabled="">[^<]*hết hạn/, 'an unusable seat is listed with its reason');
});
test('queue: blind is said out loud and never "no work"; own, stale and handover have their buttons', () => {
  const it = (o) => ({ key: o.taskId, title: 'T', titleKey: null, dutyId: null, dutyType: null, ref: 'r', seats: ['A'], due: null, dueAt: null, overdue: false, claim: 'none', handoverToMe: false, version: 1, ...o }), vi = SHELL_MESSAGES.vi;
  const draw = (q, more) => html(h(V.WorkQueue, { session: fixed({}), initial: { state: 'ok', reason: null, truncated: false, items: [], ...q }, ...more }));
  assert.ok(draw({}).includes(vi['ws.queue_empty'])); const blind = draw({ state: 'scope_unknown', reason: 'WS-SCOPE-SOURCE-UNAVAILABLE' }); assert.ok(blind.includes(vi['ws.queue_blind']) && !blind.includes(vi['ws.queue_empty'])); assert.ok(!draw({ truncated: true }).includes(vi['ws.queue_empty']));
  const out = draw({ items: [it({ taskId: '1' }), it({ taskId: '2', claim: 'mine' }), it({ taskId: '3', claim: 'stale' }), it({ taskId: '4', claim: 'other', handoverToMe: true })] }); assert.equal(out.split(vi['ws.do.claim']).length - 1, 2); assert.equal(out.split(vi['ws.do.accept']).length - 1, 1);
  assert.ok(draw({ items: [it({ taskId: '1', dutyType: 'x.a' })] }, { duty: 'x.b' }).includes(vi['ws.closing_none']));
});
test('closing card: the sign button follows the server; a card of another seat shows nothing', () => {
  const duty = { id: '5', titleKey: 'x:d', source: 'complete', check: 'match', state: 'ready', signable: true, reasons: [], can: { check: true, sign: true, reopen: false }, run: { revision: 3, asOf: '', check: { figures: [], findings: [{ code: 'DIFF', severity: 'block' }], sources: [] } }, decisions: [] }, vi = SHELL_MESSAGES.vi;
  const draw = (d, s = fixed({})) => html(h(V.ClosingCard, { session: s, dutyId: '5', initial: { ...duty, ...d } })), sign = (o) => new RegExp(`<button[^>]*>${vi['ws.do.sign']}`).exec(o)[0];
  // BA-1: what is left is offered first; the signature with a remainder appears only once someone took this very result, in time
  const gap = { signable: false, state: 'blocked', can: { check: true, sign: true, reopen: false, carry: true } }, took = { taskId: '9', revision: 3, codes: ['DIFF'], reason: 'short 5', dueAt: '2099-01-01T00:00:00Z', state: 'accepted' }, carry = vi['ws.do.sign_carry'], give = vi['ws.do.carry'];
  assert.ok(draw(gap).includes(give)); for (const c of [null, { ...took, state: 'waiting' }, { ...took, state: 'stale' }, { ...took, revision: 2 }, { ...took, dueAt: '2020-01-01T00:00:00Z' }]) assert.ok(!draw({ ...gap, carry: c }).includes(carry), JSON.stringify(c));
  assert.ok(draw({ ...gap, carry: took }).includes(carry)); assert.ok(!draw({ ...gap, carry: took }).includes(give)); assert.ok(!draw({}).includes(give));
  assert.doesNotMatch(sign(draw({})), /disabled/); assert.match(sign(draw({ signable: false })), /disabled/); assert.match(sign(draw({ can: { check: true, sign: false, reopen: false } })), /disabled/);
  // BA-C7: what a person confirmed shows its code; what the system marked has none; never "digital signature"
  const code = { evidenceId: '77', hash: 'sha256:0123456789abcdef0123', at: '' }, hist = draw({ state: 'signed', decisions: [{ id: '2', kind: 'recheck', by: 'system', at: '', reason: null, revision: 3, carriedForward: [], receipt: null }, { id: '1', kind: 'signed', by: '5', at: '', reason: null, revision: 3, carriedForward: [], receipt: code }] });
  assert.equal(hist.split(vi['ws.confirm_code']).length, 2); assert.ok(hist.includes('#77·0123456789ab') && hist.includes(code.hash)); assert.doesNotMatch(hist, /ký số|digital signature/i);
  const gone = draw({}, { ...fixed({}), handle: () => ({ seat: 'A', live: false }) }); assert.ok(gone.includes(vi['ws.card_closed']) && !gone.includes('DIFF'));
});
test('preview has no button and no data; every reason code has a sentence in both languages', () => {
  const out = html(h(V.DeskPreview, { desk: frame([block('a'), block('b', { state: 'forbidden', reason: 'WS-NOT-ALLOWED' })]) }), 'en'); assert.ok(!/<button|<select|<dl/.test(out)); assert.ok(out.includes(SHELL_MESSAGES.en['ws.preview_note']));
  for (const c of [...Object.values(WORKSPACE_REASONS), 'WS-SEAT-CHANGED']) for (const l of ['vi', 'en']) assert.ok(SHELL_MESSAGES[l][`ws.reason.${c.slice(3).toLowerCase().replace(/-/g, '_')}`], `${l} ${c}`);
  for (const [group, list] of Object.entries({ close: ['open', 'blocked', 'ready', 'signed', 'needs_recheck'], source: ['complete', 'missing', 'unknown'], decision: ['signed', 'reopened', 'recheck'] })) for (const x of list) assert.ok(SHELL_MESSAGES.en[`ws.${group}.${x}`]);
});
