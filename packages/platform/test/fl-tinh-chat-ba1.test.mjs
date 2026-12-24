// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-24 04:20 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP L-228 … L-231 — test tính chất có hạt giống cho BA-1: sinh ngẫu nhiên chuỗi thao tác / số việc / vị trí,
//   mỗi ca kiểm một bất biến; hỏng thì in hạt giống + số ca để chạy lại đúng ca đó. Dữ liệu bịa. Không thêm phụ thuộc (PRNG mulberry32).
//   FL_SEED (mặc định 20261224) · FL_CASES (mặc định theo từng tính chất) · chạy lại: FL_SEED=<hạt> node --test test/fl-tinh-chat-ba1.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const SEED = Number(process.env.FL_SEED ?? 20261224), CASES = process.env.FL_CASES ? Number(process.env.FL_CASES) : null;
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
const replay = (prop, i) => `chạy lại: FL_SEED=${SEED} node --test test/fl-tinh-chat-ba1.test.mjs (tính chất ${prop}, ca ${i})`;

const W = await world('oc_t_flba1');
const { db } = await import('../dist/db/client.js');
const A = await import('../dist/core/actions.js');
const G = await import('../dist/core/workspace/registry.js');
const X = await import('../dist/entity/workspace.js');
const C = await import('../dist/entity/collab.js');
const { defineMessages } = await import('../dist/core/i18n.js');

const DAY = '2026-12-20', SOON = () => new Date(Date.now() + 86_400_000).toISOString();
defineMessages('flb', { vi: { 'd.day': 'Chốt ngày', 'd.t': 'Nghĩa vụ sinh ngẫu nhiên' } });
const data = { codes: [], amount: 100 };
const base = { ruleVersion: 1, permission: 'wst:read', signPermission: 'wst:sign' };
G.defineDuty({ ...base, type: 'flb.close-day', titleKey: 'flb:d.day', seatRole: 'lead', escalateRole: 'chief', reopenPermission: 'wst:reopen', carryForward: ['SMALL-DIFF', 'LATE-SLIP'],
  expected: async () => [{ place: { type: 'branch', id: '7' }, step: 'close' }],
  check: async () => ({ result: data.codes.length ? 'mismatch' : 'match', amount: data.amount, madeBy: ['user:90'], findings: data.codes.map((code) => ({ code, severity: 'block' })), sources: [{ key: 's', state: 'complete', asOf: '2026-12-20T10:00:00Z', expected: 1, actual: 1 }] }) });
// L-229: các loại nghĩa vụ sinh từ hạt giống — có hay không có đường leo thang; luôn có ít nhất một loại mỗi kiểu.
const typeRng = rng(SEED ^ 0x229), TYPES = Array.from({ length: int(typeRng, 3, 7) }, (_, i) => ({ type: `flb.t${i}`, up: i === 0 ? true : i === 1 ? false : typeRng() < 0.5, place: pick(typeRng, [['branch', '7'], ['branch', '8'], ['warehouse', '70']]) }));
for (const t of TYPES) G.defineDuty({ ...base, type: t.type, titleKey: 'flb:d.t', seatRole: t.place[0] === 'warehouse' ? 'keeper' : 'lead', ...(t.up ? { escalateRole: 'chief' } : {}), expected: async () => [{ place: { type: t.place[0], id: t.place[1] } }], check: async () => ({ result: 'match', sources: [] }) });

let keeper, lead, chief, clerk, k70, lead7, n = 0, id;
const act = (def, input, uid, { perms = [], role = 'staff' } = {}) => A.runAction(def, input, { auth: W.auth(uid, W.t1, role, perms), requestId: `flb-${++n}`, idempotencyKey: `flb-key-${String(n).padStart(7, '0')}` }).then((r) => r.data);
const boss = (def, input = {}) => act(def, input, 1, { perms: ['documents:write', 'users:write'], role: 'owner' });
const why = W.reason;
/** Lời từ chối nghiệp vụ hợp lệ (WS-*, kiểm đầu vào, xung đột) là kết quả bình thường của một thao tác ngẫu nhiên; lỗi khác là lỗi thật. */
const refusal = (r) => r === 'OK' || /^WS-|^VALIDATION_ERROR$|^CONFLICT$|^FORBIDDEN$|core\.duty\.settle/.test(String(r));
const fresh = () => W.c.query("UPDATE entity_tasks SET status = 'cancelled', done_by = 'user:1', done_at = now() WHERE status = 'open'");

before(async () => {
  if (!W.url) return;
  const day = '2026-01-01';
  keeper = await W.role('keeper', ['wst:read']); lead = await W.role('lead', ['wst:read', 'wst:sign', 'wst:reopen']); chief = await W.role('chief', ['wst:read', 'wst:sign']); clerk = await W.role('clerk', []);
  for (let i = 1; i <= 12; i++) await W.user(i, i === 1 ? 'owner' : 'staff');
  k70 = `tenant:${keeper}@warehouse:70`; lead7 = `tenant:${lead}@branch:7`;
  await W.give(2, keeper, 'warehouse', 70, { day });
  for (const u of [5, 6]) { await W.give(u, lead, 'branch', 7, { purpose: 'approve', day }); await W.give(u, lead, 'branch', 7, { day }); }
  await W.give(5, lead, 'branch', 8, { day }); await W.give(7, chief, 'org_unit', 1, { day }); await W.give(10, chief, 'tenant', null, { day });
  await W.give(8, clerk, 'tenant', null, { day }); await W.give(9, clerk, 'tenant', null, { day });
  await boss(X.dutySyncAction, { businessDate: DAY });
  id = String((await W.c.query("SELECT id FROM workspace_duties WHERE duty_type = 'flb.close-day' AND place_id = 7")).rows[0].id);
});
after(async () => { await W.c?.end(); await db.destroy(); });

test('P-L229 every duty declared with a way up gets one on its task; coverage names exactly the others (L-229)', { skip }, async () => {
  const gaps = (await boss(X.workspaceCoverageAction, { businessDate: DAY })).duties.gaps;
  for (const [i, t] of TYPES.entries()) {
    const row = (await W.c.query('SELECT t.escalate_role, t.escalate_tenant_role_id FROM entity_tasks t JOIN workspace_duties d ON d.id = t.duty_id WHERE d.duty_type = $1', [t.type])).rows[0];
    assert.ok(row, `${t.type}: nghĩa vụ đã lập phải có việc — ${replay('P-L229', i)}`);
    assert.equal(!!(row.escalate_role || row.escalate_tenant_role_id), t.up, `${t.type} khai leo thang = ${t.up} — ${replay('P-L229', i)}`);
    const reasons = gaps.find((g) => g.identity.type === t.type)?.reasons ?? [];
    assert.equal(reasons.includes('NO_ESCALATION'), !t.up, `${t.type}: độ phủ NO_ESCALATION phải khớp khai báo — ${replay('P-L229', i)}`);
  }
});

test('P-L228 whatever order people act in, a signature that carries something forward always leaves an open task someone took, with a due time ahead (L-228)', { skip, timeout: 300_000 }, async (tc) => {
  let carried = 0, signedClean = 0;
  const cases = CASES ?? 12, CODES = [[], ['SMALL-DIFF'], ['LATE-SLIP'], ['SMALL-DIFF', 'LATE-SLIP']];
  const get = () => act(X.dutyGetAction, { id, seat: lead7 }, 5);
  const carryTask = async () => (await W.c.query("SELECT * FROM entity_tasks WHERE carry_duty_id = $1 AND status = 'open'", [id])).rows[0] ?? null;
  const lastDecision = async () => (await W.c.query('SELECT kind, carried_forward FROM workspace_decisions WHERE duty_id = $1 ORDER BY id DESC LIMIT 1', [id])).rows[0] ?? null;
  for (let c = 0; c < cases; c++) {
    const r = rng(SEED + 228 * 1000 + c), trail = [];
    const ops = {
      check: async () => { data.codes = pick(r, CODES); return act(X.dutyCheckAction, { id, seat: lead7 }, 5); },
      offer: async () => { const v = await get(); if (!v.run) return 'none'; return act(X.dutyCarryAction, { id, seat: lead7, revision: v.run.revision, reason: 'coin shortage', dueAt: SOON(), ...(r() < 0.5 ? { to: { role: `tenant:${clerk}`, scope: { type: 'tenant' } } } : {}) }, 5); },
      claim: async () => { const t = await carryTask(); if (!t) return 'none'; const clerkSeat = t.seat_tenant_role_id === clerk; const [u, seat] = clerkSeat ? [pick(r, [8, 9]), `tenant:${clerk}@tenant`] : [pick(r, [5, 6]), lead7]; return act(X.dutyClaimAction, { id: t.id, seat, version: t.version }, u); },
      sign: async () => { const v = await get(); if (!v.run) return 'none'; const codes = v.run?.findings?.map((f) => f.code) ?? data.codes; return act(X.dutySignAction, { id, seat: lead7, revision: v.run.revision, ...(codes.length ? { carryForward: codes, reason: 'coin shortage' } : {}) }, pick(r, [5, 6])); },
      reopen: async () => act(X.dutyReopenAction, { id, seat: lead7, reason: 'count again' }, 5),
      settle: async () => { const t = await carryTask(); if (!t || !t.claimed_by_user_id) return 'none'; data.codes = []; const seat = t.seat_tenant_role_id === clerk ? `tenant:${clerk}@tenant` : lead7; return act(X.dutySettleAction, { id: t.id, seat, version: t.version }, Number(t.claimed_by_user_id)); },
    };
    // lệch về luồng nghiệp vụ (kiểm › đề nghị › nhận › ký) nhưng chen thao tác ngẫu nhiên bất kỳ lúc nào: bất biến phải đúng ở MỌI thứ tự
    const names = Object.keys(ops), FLOW = ['check', 'offer', 'claim', 'sign'];
    for (let s = 0, at = 0; s < int(r, 8, 18); s++) {
      const op = r() < 0.6 ? FLOW[at++ % FLOW.length] : pick(r, names), res = await why(ops[op]()); trail.push(`${op}:${res}`);
      assert.ok(refusal(res), `thao tác ${op} lỗi không phải lời từ chối nghiệp vụ: ${res} — ${trail.join(' › ')} — ${replay('P-L228', c)}`);
      const d = await lastDecision();
      if (op === 'sign' && res === 'OK' && !d?.carried_forward?.length) signedClean++;
      if (d?.kind === 'signed' && d.carried_forward.length) {
        const t = await carryTask();
        assert.ok(t, `ký có chuyển tiếp mà không còn việc nào giữ phần còn lại — ${trail.join(' › ')} — ${replay('P-L228', c)}`);
        assert.ok(t.due_at, `phần còn lại không có hạn — ${trail.join(' › ')} — ${replay('P-L228', c)}`);
        if (op === 'sign' && res === 'OK') {
          carried++;
          assert.ok(t.claimed_by_user_id, `ký xong mà phần còn lại chưa có người nhận — ${trail.join(' › ')} — ${replay('P-L228', c)}`);
          assert.ok(new Date(t.due_at) > new Date(), `ký với hạn đã qua — ${trail.join(' › ')} — ${replay('P-L228', c)}`);
        }
      }
    }
    // đưa nghĩa vụ về trạng thái sạch cho ca sau: kiểm lại không còn chênh, đóng phần còn lại (nếu có), ký sạch
    data.codes = []; const t = await carryTask();
    if (t?.claimed_by_user_id) await why(ops.settle()); else if (t) await W.c.query("UPDATE entity_tasks SET status = 'cancelled', done_by = 'user:1', done_at = now() WHERE id = $1", [t.id]);
    await why(ops.reopen()); await why(act(X.dutyCheckAction, { id, seat: lead7 }, 5));
  }
  tc.diagnostic(`hạt ${SEED}: ${cases} ca · ký có chuyển tiếp ${carried} · ký sạch ${signedClean}`);
  assert.ok(carried > 0, `bộ sinh không chạm tới lần ký có chuyển tiếp nào — tăng FL_CASES hoặc đổi hạt (${replay('P-L228', '*')})`);
});

test('P-L230 my tasks show every task of mine up to the limit, whatever others have in front, and a cut list says so (L-230)', { skip, timeout: 600_000 }, async (tc) => {
  const seen = [];
  const cases = CASES ?? 6, seat = 'seat_tenant_role_id, seat_scope_type, seat_scope_id';
  for (let c = 0; c < cases; c++) {
    const r = rng(SEED + 230 * 1000 + c); await fresh();
    const others = int(r, 0, 1500), mine = r() < 0.3 ? int(r, 201, 320) : int(r, 0, 200), mineDays = new Set();
    const day = () => `2026-0${int(r, 1, 9)}-${String(int(r, 10, 28))}`;
    // việc của người khác (cùng vai ở kho khác, vai khác) và việc của tôi, xen theo hạn ngẫu nhiên
    for (let left = others; left > 0;) { const k = Math.min(left, int(r, 1, 400)); left -= k; await W.c.query(`INSERT INTO entity_tasks (tenant_id, ref, title, due_date, created_by, ${seat}) SELECT ${W.t1}, 'core.duty:${id}', 'other', $1::date, 'user:1', ${r() < 0.5 ? keeper : lead}, $2, $3 FROM generate_series(1, ${k})`, [day(), r() < 0.5 ? 'warehouse' : 'branch', r() < 0.5 ? 80 : 8]); }
    for (let left = mine; left > 0;) { const k = Math.min(left, int(r, 1, 60)), d = day(); mineDays.add(d); left -= k; await W.c.query(`INSERT INTO entity_tasks (tenant_id, ref, title, due_date, created_by, ${seat}) SELECT ${W.t1}, 'core.duty:${id}', 'mine', $1::date, 'user:1', ${keeper}, 'warehouse', 70 FROM generate_series(1, ${k})`, [d]); }
    seen.push(`${others}/${mine}`);
    const want = (await W.c.query(`SELECT id FROM entity_tasks WHERE status = 'open' AND title = 'mine' ORDER BY due_date, id LIMIT 200`)).rows.map((x) => String(x.id)).sort();
    const got = await act(C.myTasksAction, {}, 2, { perms: ['documents:read'] });
    const ids = got.tasks.map((t) => String(t.id)).sort();
    assert.deepEqual(ids, want, `${others} việc người khác + ${mine} việc của tôi: phải thấy đúng ${want.length} việc đầu của tôi — ${replay('P-L230', c)}`);
    assert.equal(got.truncated, mine > 200, `${mine} việc của tôi: báo bị cắt = ${mine > 200} — ${replay('P-L230', c)}`);
  }
  tc.diagnostic(`hạt ${SEED}: người khác/của tôi = ${seen.join(' · ')}`);
});

test('P-L231 one escalation run moves every overdue task someone can receive, however many unreceivable ones sit in front (L-231)', { skip, timeout: 600_000 }, async (tc) => {
  const seen = [];
  const cases = CASES ?? 6, ghost = await W.role('ghost', []);
  for (let c = 0; c < cases; c++) {
    const r = rng(SEED + 231 * 1000 + c); await fresh();
    const stuck = r() < 0.7 ? int(r, 200, 450) : int(r, 0, 199), movable = int(r, 1, 150);
    seen.push(`${stuck}/${movable}`);
    const kinds = [...Array(stuck).fill(ghost), ...Array(movable).fill(chief)];
    for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    // giữ thứ tự id = thứ tự đã xáo: việc kẹt có thể đứng trước mọi việc chuyển được
    for (let at = 0; at < kinds.length;) {
      let k = 1; while (at + k < kinds.length && kinds[at + k] === kinds[at]) k++;
      await W.c.query(`INSERT INTO entity_tasks (tenant_id, ref, title, due_date, created_by, seat_tenant_role_id, seat_scope_type, seat_scope_id, escalate_tenant_role_id) SELECT ${W.t1}, 'core.duty:${id}', $1, '2026-01-01', 'user:1', ${lead}, 'branch', 7, ${kinds[at]} FROM generate_series(1, ${k})`, [kinds[at] === chief ? 'movable' : 'stuck']);
      at += k;
    }
    const res = await boss(C.taskEscalateAction);
    assert.deepEqual(res, { escalated: movable, unresolved: stuck }, `${stuck} việc không ai nhận được xen với ${movable} việc chuyển được — ${replay('P-L231', c)}`);
    const left = (await W.c.query("SELECT count(*)::int AS n FROM entity_tasks WHERE status = 'open' AND title = 'movable' AND escalated_at IS NULL")).rows[0].n;
    assert.equal(left, 0, `còn ${left} việc chuyển được mà chưa chuyển — ${replay('P-L231', c)}`);
  }
  tc.diagnostic(`hạt ${SEED}: kẹt/chuyển được = ${seen.join(' · ')}`);
});
