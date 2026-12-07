// [2026-12-01 10:13 PM Johnny Chu - Chu Hoàng Anh] S006-C1-4 — huỷ đệm sau commit: thu hồi phiên trong action, một yêu cầu khác đọc chen TRƯỚC commit
//   (thấy số phiên bản cũ, nạp lại đệm). Không truyền ctx ⇒ vé cũ còn dùng được tới hết hạn đệm (lỗi tái hiện); truyền ctx ⇒ xoá lại sau commit, vé cũ hết hiệu lực ngay.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_cache_sau_commit');
const { runAction, defineAction } = await import('../dist/core/actions.js');
const { bumpSession, sessionStillValid } = await import('../dist/core/security/session-state.js');
const { db } = await import('../dist/db/client.js');

let t, c;
before(async () => {
  if (!url) return;
  t = await themDonVi(url, 'cache-commit'); c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, is_active) VALUES (701, $1, 'a@cc.vn', 'A', 'x', 'staff', true), (702, $1, 'b@cc.vn', 'B', 'x', 'staff', true)", [t]);
});
after(async () => { await c?.end(); await db.destroy(); });

const sv = async (id) => Number((await c.query('SELECT session_version FROM users WHERE id = $1', [id])).rows[0].session_version);
let n = 0;
const thuHoi = (truyenCtx) => defineAction({
  id: `thu.phien.thu-hoi-${truyenCtx ? 'ctx' : 'khong'}`, title: 'Thu hồi phiên (thử)', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['users'], evidence: false, expose: {},
  input: z.object({ userId: z.string(), oldSv: z.number() }), output: z.object({ ok: z.boolean() }),
  async handler(ctx, { userId, oldSv }) {
    await bumpSession(ctx.data.tx, userId, truyenCtx ? ctx : undefined);
    // yêu cầu khác (kết nối khác, chưa thấy dòng mới) kiểm vé cũ CHEN giữa lúc xoá và lúc commit ⇒ nạp lại đệm bằng số cũ
    assert.equal(await sessionStillValid(userId, oldSv), true, 'trước commit: kết nối khác vẫn thấy số cũ');
    return { ok: true };
  },
});
const chay = (def, userId, oldSv) => runAction(def, { userId, oldSv }, { auth: nguoi(t, 1, 'settings:write'), requestId: `r-cc-${++n}`, idempotencyKey: `cache-sau-commit-${String(n).padStart(6, '0')}` });

// [2026-12-02 10:14 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-128 — ca TÁI HIỆN lỗi cần có đệm: CACHE=off thì không có giá trị cũ để giữ ⇒ bỏ qua có lý do (SC-CACHE-P2: pnpm test phải xanh khi CACHE=off)
test('không truyền ctx: vé cũ vẫn "còn dùng được" sau khi đã thu hồi (đệm nạp chen trước commit) — đây là lỗi S006-C1-4', { skip: skip || (process.env.CACHE === 'off' && 'CACHE=off: ca tái hiện lỗi cần đệm đang bật') }, async () => {
  const old = await sv(701);
  await chay(thuHoi(false), '701', old);
  assert.equal(await sv(701), old + 1, 'CSDL đã đổi');
  assert.equal(await sessionStillValid('701', old), true, 'đệm còn giữ số cũ ⇒ vé đã thu hồi vẫn qua (tới 15 giây)');
});

test('truyền ctx: xoá lại sau commit ⇒ vé cũ hết hiệu lực ngay, vé mới qua', { skip }, async () => {
  const old = await sv(702);
  await chay(thuHoi(true), '702', old);
  assert.equal(await sessionStillValid('702', old), false, 'vé đã thu hồi bị từ chối ngay sau commit');
  assert.equal(await sessionStillValid('702', old + 1), true);
});

test('forgetRoles / forgetAllRoles / forgetSession nhận ctx (không truyền ⇒ như cũ)', async () => {
  const RA = await import('../dist/core/security/role-assignments.js');
  const SS = await import('../dist/core/security/session-state.js');
  const viec = []; const ctx = { afterCommit: (fn) => viec.push(fn) };
  RA.forgetRoles('9', ctx); RA.forgetAllRoles(ctx); SS.forgetSession('9', ctx);
  assert.equal(viec.length, 3, 'mỗi hàm đăng ký đúng một việc sau commit');
  for (const f of viec) await f();
  RA.forgetRoles('9'); RA.forgetAllRoles(); SS.forgetSession('9');
});
