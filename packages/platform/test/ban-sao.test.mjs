// [2026-12-01 08:56 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4b — bảng bản sao sinh từ khai báo, chạy thật trên CSDL:
//   khai sai bị chặn · công cụ sinh migration (không sinh đè; --check bắt tệp sửa tay) · áp migration ⇒ RLS bật · feed đổ vào bảng có kiểu (thêm, sửa, bia mộ giữ dòng)
//   · dòng sai kiểu ⇒ CẢ TRANG huỷ, con trỏ đứng yên, bảng không đổi · móc gắn nhầm trục ⇒ lỗi · API danh sách sinh sẵn của thực thể đọc được bản sao.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_ban_sao');
const FIX = fileURLToPath(new URL('./ban-sao/app-thu.mjs', import.meta.url));
const TOOL = fileURLToPath(new URL('../../../tools/sinh-ban-sao.mjs', import.meta.url));
const { matHangKeToan } = await import('./ban-sao/app-thu.mjs');
const { defineEntity, field } = await import('../dist/entity/entity.js');
const { replicaDdl, replicaProjector } = await import('../dist/entity/replica.js');
const { syncReceiver } = await import('../dist/core/sync/receiver.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

const tool = (...a) => spawnSync(process.execPath, [TOOL, '--module', FIX, ...a], { encoding: 'utf8' });

test('khai sai: replica cần trục; trường trùng cột đồng bộ; replica ở lớp khác ⇒ chặn lúc nạp', () => {
  const base = { label: 'x', storage: { table: 'x_t' }, permissions: { read: 'documents:read' }, fields: { code: field.code('Mã') } };
  assert.throws(() => defineEntity({ ...base, key: 'thu.a', class: 'replica' }), /cần replica: \{ axis \}/);
  assert.throws(() => defineEntity({ ...base, key: 'thu.b', class: 'replica', replica: { axis: 'item' }, fields: { version: field.number('v') } }), /trùng cột đồng bộ/);
  assert.throws(() => defineEntity({ ...base, key: 'thu.c', class: 'master', replica: { axis: 'item' } }), /replica chỉ dùng cho class 'replica'/);
});

test('công cụ: sinh migration đúng replicaDdl; không sinh đè; --check bắt tệp sửa tay', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ban-sao-'));
  const g = tool('--out', dir, '--so', '0901');
  assert.equal(g.status, 0, g.stdout + g.stderr);
  assert.deepEqual(readdirSync(dir), ['0901_thu_ban_sao_item.sql']);
  assert.equal(readFileSync(path.join(dir, '0901_thu_ban_sao_item.sql'), 'utf8'), replicaDdl(matHangKeToan));
  assert.equal(tool('--out', dir, '--check').status, 0);
  assert.equal(tool('--out', dir, '--so', '0902').status, 1, 'đã có ⇒ không sinh đè');
  writeFileSync(path.join(dir, '0901_thu_ban_sao_item.sql'), readFileSync(path.join(dir, '0901_thu_ban_sao_item.sql'), 'utf8').replace('uom               text', 'uom               varchar(5)'));
  const ck = tool('--out', dir, '--check');
  assert.equal(ck.status, 1);
  assert.match(ck.stdout, /lệch khai báo hiện tại/);
  assert.match(replicaDdl(matHangKeToan), /'Dịch vụ|kind IN \('hang', 'dich-vu'\)/, 'enum thành CHECK');
});

let t1, c;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'ban-sao-1');
  c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query(replicaDdl(matHangKeToan));
  await c.query(replicaDdl(matHangKeToan)); // chạy lại vô hại
  await c.query('GRANT SELECT, INSERT, UPDATE, DELETE ON thu_ban_sao_item TO oc_app; GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO oc_app');
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance, epoch, state) VALUES ($1, 'item', 'ketoan-1', 2, 'replica')", [t1]);
});
after(async () => { await c?.end(); await db.destroy(); });

const OWNER = { instance: 'ketoan-1', epoch: 2 };
const row = (id, version, data, deleted = false, ref = { code: data?.code ?? 'X', as_of: '2026-12-01' }) => ({ id, version, updated_at: new Date(version).toISOString(), deleted, data: data ?? {}, ref });
const page = (rows, cursor) => ({ data: rows, meta: { cursor, as_of: '2026-12-01T12:00:00.000Z', has_more: false, owner: OWNER } });
const src = { peer: 'ketoan-1', axis: 'item' };
const proj = replicaProjector(matHangKeToan);
const apply = (p, s = src) => db.transaction().execute((trx) => syncReceiver.applyPage(trx, t1, s, p, { onApply: proj }));
const rows = async () => (await c.query('SELECT remote_id, code, name, uom, price::text AS price, active, kind, since::text AS since, deleted, version, owner_epoch, ref_code FROM thu_ban_sao_item WHERE tenant_id = $1 ORDER BY remote_id', [t1])).rows;

test('RLS bật và ép buộc trên bảng sinh ra', { skip }, async () => {
  const r = (await c.query("SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = 'thu_ban_sao_item'")).rows[0];
  assert.deepEqual(r, { relrowsecurity: true, relforcerowsecurity: true });
});

test('feed đổ vào bảng có kiểu: thêm, sửa, bia mộ giữ dòng; cột đồng bộ đúng', { skip }, async () => {
  await apply(page([row('I1', 10, { code: 'SP-1', name: 'Trà', uom: 'chai', price: 12500.5, active: true, kind: 'hang', since: '2026-01-02', la: 'bỏ qua' }), row('I2', 11, { code: 'SP-2', name: 'Bánh' })], 'c1'));
  await apply(page([row('I1', 20, { code: 'SP-1', name: 'Trà xanh', price: 13000 }), row('I2', 21, {}, true)], 'c2'));
  assert.deepEqual(await rows(), [
    { remote_id: 'I1', code: 'SP-1', name: 'Trà xanh', uom: 'chai', price: '13000', active: true, kind: 'hang', since: '2026-01-02', deleted: false, version: '20', owner_epoch: 2, ref_code: 'SP-1' },
    { remote_id: 'I2', code: 'SP-2', name: 'Bánh', uom: null, price: null, active: null, kind: null, since: null, deleted: true, version: '21', owner_epoch: 2, ref_code: 'X' },
  ]);
});

test('dòng sai kiểu ⇒ CẢ TRANG huỷ, con trỏ đứng yên, bảng không đổi', { skip }, async () => {
  const before = await rows();
  const cur = await db.transaction().execute((trx) => syncReceiver.cursor(trx, t1, src));
  const e = await apply(page([row('I3', 30, { code: 'SP-3', name: 'Sữa' }), row('I4', 31, { code: 'SP-4', name: 'Cà phê', price: 'mười nghìn' })], 'c3')).catch((x) => x);
  assert.match(e.message, /I4 từ ketoan-1 sai kiểu ở price/);
  assert.deepEqual(await rows(), before, 'I3 cũng không vào (cả trang huỷ)');
  assert.equal(await db.transaction().execute((trx) => syncReceiver.cursor(trx, t1, src)), cur);
  const k = await apply(page([row('I5', 32, { code: 'SP-5', name: 'Kẹo', kind: 'khac' })], 'c3')).catch((x) => x);
  assert.match(k.message, /sai kiểu ở kind/, 'enum ngoài danh sách');
});

test('móc gắn nhầm trục ⇒ lỗi rõ; API danh sách sinh sẵn của thực thể đọc được bản sao', { skip }, async () => {
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance, epoch, state) VALUES ($1, 'partner', 'ketoan-1', 2, 'replica')", [t1]);
  const e = await apply(page([row('P1', 1, { code: 'KH-1', name: 'Khách' })], 'p1'), { peer: 'ketoan-1', axis: 'partner' }).catch((x) => x);
  assert.match(e.message, /gắn nhầm móc/);
  const l = (await runAction(matHangKeToan.actions.list, {}, { auth: nguoi(t1, 2, 'documents:read'), requestId: 'r-bs-1' })).data;
  assert.deepEqual(l.data.map((r) => [r.code, r.name]).sort(), [['SP-1', 'Trà xanh'], ['SP-2', 'Bánh']]);
  assert.equal(matHangKeToan.actions.create, undefined, 'bản sao không sinh ghi (SC-ENT-1)');
});
