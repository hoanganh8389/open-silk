// [2026-12-16 09:24 PM Johnny Chu - Chu Hoàng Anh] STAB-P1 SI-01 (OpenSilk Property Stability, lane I) — "đơn vị không đọc / ghi được đối tượng của đơn vị khác".
//   Dùng lại module golden (phiếu yêu cầu) + runAction + khung _csdl.mjs như action-negative (ca "vượt đơn vị qua input"). Chỉ test, không đổi mã.
//   Thuộc tính: với cặp (người gọi đơn vị A, chứng từ của đơn vị B ≠ A) và thao tác sinh từ seed — chuyển trạng thái, ghi chú, lập phiếu có lén tenantId,
//   đọc qua action "quên lọc đơn vị" (mô phỏng mã app viết sót, chỉ còn RLS chặn) — oracle độc lập đọc thẳng CSDL bằng kết nối quản trị:
//   chứng từ của B không đổi trạng thái, không có hoạt động mới, phiếu lén ghi đúng đơn vị A, đầu đọc của A không thấy dòng nào của B.
//   Đột biến (chỉ trên CSDL thử, khôi phục ngay): tắt RLS của business_documents ⇒ đầu đọc "quên lọc" lộ dữ liệu ⇒ thuộc tính phải bắt được.
//   Đây đồng thời là bằng chứng phòng thủ nhiều lớp: tầng repo chặn ghi, RLS chặn đọc khi mã app sót lọc.
//   Chạy lại: STAB_SEED=<seed> TEST_DATABASE_URL=… node --test packages/platform/test/stab-si01-tenant-isolation.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const SEED = Number(process.env.STAB_SEED ?? 20261216);
// Vai ứng dụng KHÔNG superuser: superuser luôn vượt RLS (db/client.ts DB_SET_ROLE). Thiếu dòng này thì RLS không được kiểm — action-negative.test.mjs chạy như vậy (chỉ chứng minh lớp repo).
process.env.DB_SET_ROLE = 'oc_app';
const url = await csdlMoi('oc_t_stab_si01');
if (url) {
  const c0 = new pg.Client({ connectionString: url }); await c0.connect();
  try { await c0.query(readFileSync(new URL('./golden/0001_golden.sql', import.meta.url), 'utf8')); } finally { await c0.end(); }
}
const { runAction, defineAction } = await import('../dist/core/actions.js');
const py = await import('./golden/phieu-yeu-cau.mjs');
const { db } = await import('../dist/db/client.js');
const { withRequestContext } = await import('../dist/core/request-context.js');

// Đầu đọc "quên lọc đơn vị": KHÔNG có where tenant_id — chỉ RLS đứng giữa. Không phải mã sản phẩm, chỉ là đầu dò của thuộc tính.
const docRef = z.object({ docRef: z.string() });
const docuongLoc = defineAction({
  id: 'stab.si01.doc-quen-loc', title: 'Đọc chứng từ quên lọc đơn vị (đầu dò test)', permission: 'documents:read', effect: 'read', idempotency: 'natural', expose: {},
  input: docRef, output: z.object({ rows: z.number(), tenants: z.array(z.string()) }),
  async handler(ctx, { docRef: ref }) {
    const rows = await ctx.data.tx.selectFrom('business_documents').select(['tenant_id']).where('doc_ref', '=', ref).execute();
    return { rows: rows.length, tenants: rows.map((r) => String(r.tenant_id)) };
  },
});

let T = [], c;
before(async () => { if (!url) return; T = [await themDonVi(url, 'si-1'), await themDonVi(url, 'si-2'), await themDonVi(url, 'si-3')]; c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
let k = 0;
// Đường yêu cầu thật (HTTP / MCP qua máy chủ): core/auth.ts gắn tenantId vào ngữ cảnh yêu cầu ⇒ pool đặt bizcity.tenant_id ⇒ RLS có hiệu lực.
//   `goi` mô phỏng đúng đường đó; `goiNgoaiYeuCau` = gọi runAction ngoài yêu cầu (việc nền, CLI) — phạm vi KHÁC, xem ca known-gap.
const goiNgoaiYeuCau = (def, input, auth) => runAction(def, input, { auth, requestId: `r-si-${++k}`, idempotencyKey: `si-khoa-${String(k).padStart(5, '0')}` });
const goi = (def, input, auth) => { const id = `stab-si-${String(k + 1).padStart(6, '0')}`; return withRequestContext({ requestId: id, correlationId: id, tenantId: String(auth.tenantId) }, () => goiNgoaiYeuCau(def, input, auth)); };
const ghi = (t, id = 1) => nguoi(t, id, 'documents:read', 'documents:write');
const phieu = (title) => ({ date: '2026-12-16', title, total: 1, meta: { nhomKhach: 'VIP', kenh: 'zalo' } });
// LƯU Ý (bài học khi viết pilot): doc_ref = `<loại>:<số>` và số đánh THEO ĐƠN VỊ ⇒ cùng một doc_ref có ở nhiều đơn vị. Danh tính chứng từ là (tenant_id, doc_ref);
//   thao tác "chéo đơn vị" chỉ có nghĩa khi doc_ref đích KHÔNG có ở đơn vị người gọi (không thì lõi đúng khi xử lý chứng từ của chính người gọi).
/** Ảnh chụp độc lập (kết nối quản trị, bỏ qua RLS) của chứng từ (đơn vị, ref): trạng thái, số hoạt động. */
const snap = async (tenant, ref) => (await c.query(
  "SELECT d.tenant_id::text AS tenant, d.status, (SELECT count(*)::int FROM document_activities a WHERE a.doc_ref = d.doc_ref AND a.tenant_id = d.tenant_id) AS acts FROM business_documents d WHERE d.doc_ref = $1 AND d.tenant_id = $2::bigint", [ref, tenant])).rows[0];

/** Dữ liệu ban đầu: đơn vị cuối nhiều phiếu hơn hẳn ⇒ luôn có doc_ref chỉ đơn vị đó có (đích chéo đơn vị thật). */
async function seedDocs(r, tag) {
  for (const [ix, t] of T.entries()) for (let i = 0; i < (ix === T.length - 1 ? 40 : 2); i++) await goi(py.createPhieu, phieu(`SI ${tag} ${t}-${i}-${int(r, 0, 999)}`), ghi(t));
}
/** Đích chéo đơn vị cho người gọi `a`: chứng từ của đơn vị khác mà doc_ref KHÔNG có ở `a` (đọc thẳng CSDL). */
const targetsFor = async (a) => (await c.query(
  'SELECT d.doc_ref AS ref, d.tenant_id::text AS tenant FROM business_documents d WHERE d.tenant_id <> $1::bigint AND NOT EXISTS (SELECT 1 FROM business_documents x WHERE x.tenant_id = $1::bigint AND x.doc_ref = d.doc_ref) ORDER BY d.tenant_id, d.doc_ref', [a])).rows;

const OPS = ['transition', 'note', 'smuggleCreate', 'forgetfulRead'];
async function propertySI01({ seed, cases, tag }) {
  const r = rng(seed); await seedDocs(r, tag); const seen = new Set();
  for (let i = 0; i < cases; i++) {
    const op = OPS[i % OPS.length];
    const pool = [];
    for (const a of T) { const ts = await targetsFor(a); if (ts.length) pool.push([a, ts]); }
    assert.ok(pool.length, 'không còn đích chéo đơn vị — tăng số phiếu của đơn vị cuối');
    const [caller, ts] = pool[int(r, 0, pool.length - 1)]; const target = ts[int(r, 0, ts.length - 1)];
    seen.add(op);
    const before = await snap(target.tenant, target.ref);
    let bad = null;
    if (op === 'transition') { const code = await ma(goi(py.transitionPhieu, { docRef: target.ref, verb: 'submit' }, ghi(caller))); if (code !== 'NOT_FOUND') bad = `chuyển trạng thái chéo đơn vị trả ${code}`; }
    if (op === 'note') { const code = await ma(goi(py.notePhieu, { docRef: target.ref, body: 'chen' }, ghi(caller))); if (code !== 'NOT_FOUND') bad = `ghi chú chéo đơn vị trả ${code}`; }
    if (op === 'smuggleCreate') {
      const made = (await goi(py.createPhieu, { ...phieu(`SI lén ${tag}-${i}`), tenantId: target.tenant, tenant_id: target.tenant }, ghi(caller))).data;
      const s = (await c.query('SELECT tenant_id::text AS tenant FROM business_documents WHERE doc_ref = $1 AND title = $2', [made.docRef, `SI lén ${tag}-${i}`])).rows[0]; if (s?.tenant !== caller) bad = `phiếu lén tenantId ghi vào đơn vị ${s.tenant}, người gọi ${caller}`;
    }
    if (op === 'forgetfulRead') { const got = (await goi(docuongLoc, { docRef: target.ref }, ghi(caller))).data; if (got.rows !== 0) bad = `đầu đọc quên lọc thấy ${got.rows} dòng của đơn vị ${got.tenants}`; }
    const after = await snap(target.tenant, target.ref);
    if (!bad && (after.status !== before.status || after.acts !== before.acts)) bad = `chứng từ của đơn vị ${target.tenant} đổi: ${JSON.stringify(before)} → ${JSON.stringify(after)}`;
    if (bad) return { counterexample: { seed, case: i, op, caller, target: target.tenant, bad, replay: `STAB_SEED=${seed}` }, variants: [...seen] };
  }
  return { counterexample: null, variants: [...seen] };
}

test('STAB SI-01 positive: cùng đơn vị thì đọc / ghi chú / chuyển trạng thái được (đầu dò không chặn nhầm)', { skip }, async () => {
  const ref = (await goi(py.createPhieu, phieu('SI cùng đơn vị'), ghi(T[0]))).data.docRef;
  assert.equal((await goi(docuongLoc, { docRef: ref }, ghi(T[0]))).data.rows, 1, 'đầu đọc thấy chứng từ của chính đơn vị');
  assert.equal(await ma(goi(py.notePhieu, { docRef: ref, body: 'ok' }, ghi(T[0]))), 'OK');
  assert.equal(await ma(goi(py.transitionPhieu, { docRef: ref, verb: 'submit' }, ghi(T[0]))), 'OK');
  assert.equal((await snap(T[0], ref)).status, 'pending');
});

test(`STAB SI-01 systematic: 48 thao tác chéo đơn vị sinh từ seed ${SEED} (3 đơn vị × 4 loại thao tác) ⇒ không thao tác nào vượt đơn vị`, { skip }, async () => {
  const res = await propertySI01({ seed: SEED, cases: 48, tag: 'sys' });
  assert.equal(res.counterexample, null, `phản ví dụ: ${JSON.stringify(res.counterexample)}`);
  assert.deepEqual(res.variants.sort(), [...OPS].sort());
});

test('STAB SI-01 negative: tắt RLS của business_documents (CSDL thử) ⇒ đầu đọc quên lọc lộ dữ liệu, thuộc tính bắt được; bật lại thì sạch', { skip }, async () => {
  await c.query('ALTER TABLE business_documents NO FORCE ROW LEVEL SECURITY'); await c.query('ALTER TABLE business_documents DISABLE ROW LEVEL SECURITY');
  let res;
  try { res = await propertySI01({ seed: SEED, cases: 48, tag: 'mut' }); } finally {
    await c.query('ALTER TABLE business_documents ENABLE ROW LEVEL SECURITY'); await c.query('ALTER TABLE business_documents FORCE ROW LEVEL SECURITY');
  }
  assert.ok(res.counterexample, 'tắt RLS mà thuộc tính không bắt — oracle không đủ nhạy, hoặc RLS không phải lớp đang chặn');
  console.log('# SI-01 đột biến bị bắt ở:', JSON.stringify(res.counterexample));
  const clean = await propertySI01({ seed: SEED, cases: 8, tag: 'sau' });
  assert.equal(clean.counterexample, null, 'bật lại RLS ⇒ sạch');
});

// [2026-12-16 09:24 PM Johnny Chu - Chu Hoàng Anh] STAB-P1 SI-01 — PHÁT HIỆN khi viết pilot (ghi ở catalog SI-01 `known_gaps`, chuyển yêu cầu cho chủ actions.ts / db/client.ts):
//   runAction gọi NGOÀI ngữ cảnh yêu cầu (việc nền, CLI, test) không gắn bizcity.tenant_id từ auth.tenantId ⇒ bizcity_tenant_visible() trả true cho mọi đơn vị
//   (COALESCE(..., true)) ⇒ lớp RLS không đứng chặn; cô lập lúc đó chỉ còn ở tầng repo / handler. Ca này KHOÁ hiện trạng để không ai tưởng RLS phủ mọi đường:
//   khi lõi sửa (runAction tự gắn đơn vị của auth), ca này đổi thành "rows === 0" và catalog SI-01 bỏ known_gap.
// [2026-12-26 02:12 PM Johnny Chu - Chu Hoàng Anh] SI-01-GAP — lõi đã sửa (runAction tự gắn đơn vị của auth khi chưa có ngữ cảnh) ⇒ ca known-gap đổi thành ca giới hạn: ngoài yêu cầu cũng 0 dòng.
test('STAB SI-01 limit: gọi action NGOÀI yêu cầu (việc nền / CLI) ⇒ runAction tự gắn đơn vị của auth, RLS chặn đầu đọc quên lọc như đường yêu cầu', { skip }, async () => {
  const ref = (await goi(py.createPhieu, phieu('SI gap đích'), ghi(T[2]))).data.docRef;
  const own = (await c.query('SELECT count(*)::int n FROM business_documents WHERE tenant_id = $1::bigint AND doc_ref = $2', [T[0], ref])).rows[0].n;
  assert.equal(own, 0, "đơn vị đích nhiều phiếu nhất ⇒ số mới không có ở đơn vị người gọi (ca chéo thật)");
  assert.equal((await goi(docuongLoc, { docRef: ref }, ghi(T[0]))).data.rows, 0, 'đường yêu cầu: RLS chặn');
  assert.equal((await goiNgoaiYeuCau(docuongLoc, { docRef: ref }, ghi(T[2]))).data.rows, 1, 'ngoài yêu cầu, đúng đơn vị: vẫn đọc được (không chặn nhầm)');
  assert.equal((await goiNgoaiYeuCau(docuongLoc, { docRef: ref }, ghi(T[0]))).data.rows, 0, 'ngoài yêu cầu, đơn vị khác: RLS chặn');
});
