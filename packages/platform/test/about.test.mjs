// [2026-11-29 08:44 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 — thông tin phiên bản cho chân trang: app lấy từ bizcity.app.json, Open Silk lấy từ gói lõi (không phải gốc app)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// [2026-12-05 02:17 PM Johnny Chu - Chu Hoàng Anh] TEST-ENV-ORDER (L-159) — CSDL thử TRƯỚC mọi import ../dist: trước đây about.js nạp config/env trước csdlMoi ⇒ env gắn vào
//   mặc định postgres://ketoan@localhost:5434/ketoan (CSDL dev của open-ketoan) và test chạy core.meta.about vào đó; trên Linux không có máy đó ⇒ ECONNREFUSED.
const { csdlMoi, themDonVi, nguoi, skip } = await import('./_csdl.mjs');
const url = await csdlMoi('oc_t_about');
const { readAbout, aboutMetaAction } = await import('../dist/core/about.js');

const dir = () => mkdtempSync(path.join(tmpdir(), 'oc-about-'));
const viet = (d, f, o) => { mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, f), JSON.stringify(o)); };

test('app lấy tên + phiên bản từ bizcity.app.json; Open Silk lấy từ gói lõi, khác phiên bản app', () => {
  const app = dir(), core = dir();
  viet(app, 'bizcity.app.json', { id: 'open-cake', name: 'Open Cake', version: '2.3.1' });
  viet(app, 'package.json', { name: 'open-cake', version: '9.9.9' });
  viet(core, 'package.json', { name: '@bizcity/platform', version: '0.7.0' });
  const a = readAbout({ appDir: app, coreDir: core, sha: '' });
  assert.deepEqual(a.app, { id: 'open-cake', name: 'Open Cake', version: '2.3.1' });
  assert.deepEqual(a.openSilk, { version: '0.7.0' });
  assert.equal(a.commit, null);
});

test('thiếu bizcity.app.json ⇒ dùng package.json gốc app; thiếu cả hai ⇒ giá trị mặc định, không ném', () => {
  const app = dir(), core = dir();
  viet(app, 'package.json', { name: 'open-ketoan', version: '1.4.0' });
  assert.deepEqual(readAbout({ appDir: app, coreDir: core }).app, { id: 'open-ketoan', name: 'open-ketoan', version: '1.4.0' });
  const trong = readAbout({ appDir: dir(), coreDir: dir() });
  assert.deepEqual([trong.app.version, trong.openSilk.version], ['0.0.0', '0.0.0']);
});

test('mã commit: chỉ nhận hex 7–40 ký tự, rút còn 12; chuỗi lạ ⇒ null', () => {
  const app = dir();
  assert.equal(readAbout({ appDir: app, coreDir: app, sha: 'ABCDEF0123456789abcdef' }).commit, 'abcdef012345');
  assert.equal(readAbout({ appDir: app, coreDir: app, sha: 'rm -rf /' }).commit, null);
});

test('core.meta.about: công khai, chỉ đọc, có REST + MCP; trong repo này Open Silk = phiên bản gói lõi', async () => {
  assert.equal(aboutMetaAction.permission, 'public');
  assert.equal(aboutMetaAction.effect, 'read');
  assert.equal(aboutMetaAction.expose.http.path, '/api/v1/meta/about');
  const that = readAbout();
  const pkg = JSON.parse((await import('node:fs')).readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(that.openSilk.version, pkg.version);
  assert.equal(that.app.id, 'open-core');
  assert.ok(!JSON.stringify(that).match(/[A-Za-z]:\|\/home\/|\/Users\//), 'không có đường dẫn máy');
});

// [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 — rủi ro lộ phiên bản: chưa đăng nhập chỉ nhận phiên bản Open Silk; đã đăng nhập nhận đủ
const { publicAbout } = await import('../dist/core/about.js');

test('publicAbout: chỉ còn openSilk, không app / chuẩn / commit', () => {
  const day = { app: { id: 'a', name: 'A', version: '9.9.9' }, openSilk: { version: '0.7.0' }, standard: '1.0', commit: 'abcdef012345' };
  assert.deepEqual(publicAbout(day), { openSilk: { version: '0.7.0' } });
});

test('core.meta.about chạy thật: chưa đăng nhập ⇒ chỉ phiên bản Open Silk; đã đăng nhập ⇒ thêm app', { skip }, async () => {
  const { runAction } = await import('../dist/core/actions.js');
  const { db } = await import('../dist/db/client.js');
  try {
    const t = await themDonVi(url, 'ab-1');
    const pub = (await runAction(aboutMetaAction, {}, { requestId: 'r-ab-0001' })).data;
    assert.deepEqual(Object.keys(pub), ['openSilk']);
    const login = (await runAction(aboutMetaAction, {}, { auth: nguoi(t, 1), requestId: 'r-ab-0002' })).data;
    assert.equal(login.app.id, 'open-core');
    assert.equal(login.openSilk.version, pub.openSilk.version);
  } finally { await db.destroy(); }
});
