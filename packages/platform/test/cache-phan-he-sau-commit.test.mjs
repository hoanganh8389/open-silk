// [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 — đệm phân hệ tắt (core.modules.disabled) dời sang defineCache + xoá lại SAU commit.
//   Tái hiện cùng loại lỗi S006-C1-4: tắt phân hệ trong action, một yêu cầu khác đọc chen TRƯỚC commit (kết nối khác thấy "đang bật", nạp lại đệm).
//   Không truyền ctx ⇒ phân hệ đã tắt vẫn "đang bật" tới hết hạn 30 giây; truyền ctx ⇒ xoá lại sau commit, thấy "tắt" ngay.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_cache_phan_he');
const { runAction, defineAction } = await import('../dist/core/actions.js');
const { setModuleEnabled } = await import('../dist/core/module-lifecycle.js');
const { disabledModules, forgetTenantModules } = await import('../dist/core/module-registry.js');
const { listCaches } = await import('../dist/cache/cache.js');
const { db } = await import('../dist/db/client.js');

const BAT = process.env.CACHE === 'off' ? { skip: 'CACHE=off: ca này kiểm chính cơ chế đệm' } : skip ? { skip } : {};
const mods = [{ manifest: { key: 'thu-kho', version: '1.0.0' } }, { manifest: { key: 'thu-ban', version: '1.0.0' } }];
let t;
before(async () => { if (url) t = await themDonVi(url, 'cache-phan-he'); });
after(async () => { await db.destroy(); });

let n = 0;
const tat = (key, truyenCtx) => defineAction({
  id: `thu.phan-he.tat-${key}-${truyenCtx ? 'ctx' : 'khong'}`, title: 'Tắt phân hệ (thử)', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['settings'], evidence: false, expose: {},
  input: z.object({}), output: z.object({ ok: z.boolean() }),
  async handler(ctx) {
    await setModuleEnabled(ctx.data.tx, { tenantId: ctx.tenant.id, key, enabled: false, by: ctx.actor.id, reason: 'thử xoá đệm sau commit' }, mods, truyenCtx ? ctx : undefined);
    // yêu cầu khác (pool, chưa thấy dòng mới) đọc CHEN giữa lúc xoá và lúc commit ⇒ nạp lại đệm bằng trạng thái cũ
    assert.equal((await disabledModules(ctx.tenant.id)).has(key), false, 'trước commit: kết nối khác vẫn thấy đang bật');
    return { ok: true };
  },
});
const chay = (def) => runAction(def, {}, { auth: nguoi(t, 1, 'settings:write'), requestId: `r-ph-${++n}`, idempotencyKey: `cache-phan-he-${String(n).padStart(6, '0')}` });

test('đệm phân hệ tắt nằm ở lớp cache chung (listCaches thấy "core.modules.disabled", hạn 30 giây)', () => {
  const v = listCaches().find((x) => x.name === 'core.modules.disabled');
  assert.ok(v, 'có trong listCaches (Bàn soi thấy)');
  assert.deepEqual([v.scope, v.ttlMs], ['site', 30_000]);
});

test('không truyền ctx: phân hệ đã tắt vẫn "đang bật" sau commit (đệm nạp chen trước commit) — lỗi S006-C2-3 tái hiện', BAT, async () => {
  forgetTenantModules(t);
  await chay(tat('thu-kho', false));
  assert.equal((await disabledModules(t)).has('thu-kho'), false, 'đệm còn giữ trạng thái cũ (tới 30 giây)');
  forgetTenantModules(t);
  assert.equal((await disabledModules(t)).has('thu-kho'), true, 'CSDL đã ghi tắt');
});

test('truyền ctx: xoá lại sau commit ⇒ thấy "tắt" ngay', BAT, async () => {
  forgetTenantModules(t);
  await chay(tat('thu-ban', true));
  assert.equal((await disabledModules(t)).has('thu-ban'), true, 'phân hệ đã tắt bị chặn ngay sau commit');
});
