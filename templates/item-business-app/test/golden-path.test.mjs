// [2026-12-06 01:44 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-6 — nghiệm thu template: sáu hồ sơ vàng đi hết ĐƯỜNG VÀNG qua cổng THẬT trên PostgreSQL (UIF-AT01: 0 mã, 0 DDL cho loại) + ca âm. Bỏ qua (SKIP) khi không có TEST_DATABASE_URL — SKIP không phải PASS.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { core, fromCore } from '../core.mjs';
const { csdlMoi, themDonVi, nguoi, skip } = await import(core('platform/test/_csdl.mjs'));
const pg = (await fromCore('pg')).default;
const here = path.dirname(fileURLToPath(import.meta.url));

// [2026-12-07 05:10 AM Johnny Chu - Chu Hoàng Anh] UIF-CANON-2 — tên CSDL riêng: trùng item-lifecycle-app ⇒ hai bộ chạy song song xoá CSDL của nhau (ten-csdl-duy-nhat)
const url = await csdlMoi('oc_t_item_business_tpl');
const { runAction } = await import(core('platform/dist/core/actions.js'));
const { db } = await import(core('platform/dist/db/client.js'));
const { listItemProfiles, getItemType } = await import(core('platform/dist/core/item-types.js'));
const { clearPorts } = await import(core('platform/dist/core/ports.js'));
const { listItemStepEventTypes, clearItemStepEvents } = await import(core('platform/dist/core/item-events.js'));
const { newId } = await import(core('contracts/dist/index.js'));
const { loadItemTypes, clearItemTypes, DECLARATION } = await import('../item-types.mjs');
const { recordStep } = await import('../step.mjs');

let t1, c; let k = 0;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'tpl-1'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
beforeEach(() => { clearItemTypes(); clearPorts(); clearItemStepEvents(); });
const ghi = (steps) => runAction(recordStep, { steps }, { auth: nguoi(t1, 1, 'documents:read', 'documents:write'), requestId: `r-tpl-${++k}`, idempotencyKey: `tpl-khoa-${String(k).padStart(5, '0')}` });

test('UIF-AT01 — sáu loại là DỮ LIỆU: tệp khai không có SQL / mã, nạp xong có đủ sáu loại, không bảng nào được tạo cho loại', { skip }, async () => {
  const raw = readFileSync(DECLARATION, 'utf8');
  assert.ok(!/\b(CREATE|ALTER|DROP|INSERT)\b/i.test(raw.replace(/"\$comment"[^\n]*/, '')), 'tệp khai không chứa SQL');
  const before = (await c.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_schema = 'public'")).rows[0].n;
  const keys = loadItemTypes();
  assert.equal(keys.length, 6);
  assert.deepEqual(keys.map((x) => getItemType(x).profileId).sort(), listItemProfiles().map((p) => p.id).sort(), 'mỗi hồ sơ vàng đúng một loại');
  assert.equal((await c.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_schema = 'public'")).rows[0].n, before, '0 DDL');
  assert.deepEqual(listItemStepEventTypes(), ['mine.item.stepped'], 'đã khai loại sự kiện của app');
});

for (const prof of ['goods', 'service', 'consumable', 'raw_material', 'tool', 'fixed_asset']) {
  test(`đường vàng ${prof}: đi hết, mỗi bước nối chứng từ trước, trạng thái đúng hồ sơ`, { skip }, async () => {
    loadItemTypes();
    const p = listItemProfiles().find((x) => p0(x, prof));
    const item = newId('item'); let prev;
    const where = p.nature === 'service' ? { acceptance_ref: 'NT-1' } : { location: 'KHO1' };
    for (const [i, id] of p.golden_path.entries()) {
      const t = p.transitions.find((x) => x.id === id);
      const doc = `mine.d${i}:${prof}`;
      const step = { typeKey: `mine.${prof}`, typeVersion: 1, transition: id, fromState: t.from, doc, ...(t.link && prev ? { prev } : {}), keys: { item_id: item, qty: '1', uom: 'cai', purpose: 'demo', ...where } };
      assert.deepEqual((await ghi([step])).data.to, [t.to], `${prof} › ${id}`);
      prev = doc;
    }
  });
}
function p0(x, id) { return x.id === id; }

test('ca âm: đi tắt (nhảy cóc trạng thái), thiếu chứng từ bước trước, loại chưa nạp — đều bị chặn, không ghi dở', { skip }, async () => {
  loadItemTypes();
  const g = listItemProfiles().find((x) => x.id === 'goods');
  const item = newId('item'); const keys = { item_id: item, qty: '1', uom: 'cai', purpose: 'demo', location: 'KHO1' };
  const ban = g.transitions.find((x) => x.id === 'ban');
  await assert.rejects(ghi([{ typeKey: 'mine.goods', typeVersion: 1, transition: 'ban', fromState: 'new', doc: 'mine.x:1', prev: 'mine.y:0', keys }]), /ban|new|in_stock|BAD_TRANSITION|đi từ/i, 'bán khi chưa nhập kho');
  await assert.rejects(ghi([{ typeKey: 'mine.goods', typeVersion: 1, transition: 'ban', fromState: ban.from, doc: 'mine.x:2', keys }]), /prev/i, 'thiếu chứng từ bước trước');
  clearItemTypes();
  await assert.rejects(ghi([{ typeKey: 'mine.goods', typeVersion: 1, transition: 'mua', fromState: 'new', doc: 'mine.x:3', keys }]), /chưa đăng ký|TYPE_UNKNOWN/i, 'loại chưa nạp');
});
