// [2026-12-05 04:10 PM Johnny Chu - Chu Hoàng Anh] UAR-03 L-UAR-1/2/3 (docs/uar/30 §3) — vòng đời module trên Postgres thật:
//   L-UAR-1 hook onInstall / onUpgrade ném ⇒ module_registry KHÔNG ghi bản mới (trước: ghi trước hook ⇒ "đã cài giả", hook không bao giờ chạy lại);
//   L-UAR-2 module gốc lỗi migration ⇒ module cần nó bị CHẶN (blocked), không chạy migration / hook;
//   L-UAR-3 cùng phiên bản khác băm ⇒ production từ chối (không rehash im lặng); dev vẫn rehash.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sql } from 'kysely';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_module_uar');
const L = await import('../dist/core/module-lifecycle.js');
const { db } = await import('../dist/db/client.js');

const goi = [];
const dir = (files) => { const d = mkdtempSync(path.join(tmpdir(), 'mod-uar-')); for (const [n, s] of Object.entries(files)) writeFileSync(path.join(d, n), s); return d; };
const reg = async (key) => (await sql`SELECT version, build_hash, history FROM module_registry WHERE key = ${key}`.execute(db)).rows[0];
const H = (c) => `sha256:${c.repeat(64)}`;
const opts = (extra = {}) => ({ by: 'test', hashOf: L.hashOfIdentity, connectionString: url, ...extra });

before(async () => { if (url) await themDonVi(url, 'mod-uar'); });
after(async () => { L.resetModules(); await db.destroy(); });

test('L-UAR-1 onInstall ném ⇒ không ghi module_registry, báo lỗi; lần sau chạy lại hook rồi mới ghi', { skip }, async () => {
  let hong = true;
  const m = { manifest: { key: 'uar-hook', version: '1.0.0' }, lifecycle: { onInstall: async () => { goi.push('install'); if (hong) throw new Error('hook hỏng'); } } };
  const r = await L.installModules([m], opts());
  assert.deepEqual(r.installed, []);
  assert.ok(r.errors.some((e) => /^uar-hook: .*hook hỏng/.test(e)), r.errors.join('; '));
  assert.equal(await reg('uar-hook'), undefined, 'hook lỗi ⇒ chưa có dòng sổ (không "đã cài giả")');
  hong = false;
  const r2 = await L.installModules([m], opts());
  assert.deepEqual(r2.installed, ['uar-hook']);
  assert.deepEqual(goi.splice(0), ['install', 'install'], 'lần hai chạy lại onInstall');
  assert.equal((await reg('uar-hook')).version, '1.0.0');
});

test('L-UAR-1 onUpgrade ném ⇒ giữ bản cũ trong sổ; lần sau chạy lại onUpgrade', { skip }, async () => {
  let hong = true;
  const m = (version) => ({ manifest: { key: 'uar-up', version }, lifecycle: { onUpgrade: async (_c, v) => { goi.push(`up:${v.from}>${v.to}`); if (hong) throw new Error('nâng hỏng'); } } });
  await L.installModules([m('1.0.0')], opts());
  const r = await L.installModules([m('1.1.0')], opts());
  assert.deepEqual(r.upgraded, []);
  assert.ok(r.errors.some((e) => /^uar-up: .*nâng hỏng/.test(e)));
  const h = await reg('uar-up');
  assert.equal(h.version, '1.0.0', 'bản trong sổ chưa đổi');
  assert.deepEqual(h.history.map((x) => x.action), ['install']);
  hong = false;
  const r2 = await L.installModules([m('1.1.0')], opts());
  assert.deepEqual(r2.upgraded, [{ key: 'uar-up', from: '1.0.0', to: '1.1.0' }]);
  assert.deepEqual(goi.splice(0), ['up:1.0.0>1.1.0', 'up:1.0.0>1.1.0']);
  assert.equal((await reg('uar-up')).version, '1.1.0');
});

test('L-UAR-2 module gốc lỗi migration ⇒ module cần nó bị chặn (blocked), không migration, không hook; module độc lập vẫn cài', { skip }, async () => {
  const goc = { manifest: { key: 'uar-goc', version: '1.0.0' }, migrations: dir({ '0001_x.sql': 'CREATE TABLE khong_rls (tenant_id bigint, id int);' }), lifecycle: { onInstall: async () => goi.push('goc') } };
  const con = { manifest: { key: 'uar-con', version: '1.0.0' }, requires: { modules: { 'uar-goc': '^1' } }, lifecycle: { onInstall: async () => goi.push('con') } };
  const chau = { manifest: { key: 'uar-chau', version: '1.0.0' }, requires: { modules: { 'uar-con': '^1' } }, lifecycle: { onInstall: async () => goi.push('chau') } };
  const rieng = { manifest: { key: 'uar-rieng', version: '1.0.0' }, lifecycle: { onInstall: async () => goi.push('rieng') } };
  const r = await L.installModules([chau, con, goc, rieng], opts());
  assert.deepEqual(r.installed, ['uar-rieng']);
  assert.deepEqual(goi.splice(0), ['rieng']);
  assert.deepEqual(r.blocked, [{ key: 'uar-con', by: ['uar-goc'] }, { key: 'uar-chau', by: ['uar-con'] }]);
  assert.ok(r.errors.some((e) => e.startsWith('uar-goc: ')));
  assert.ok(r.errors.some((e) => e.startsWith('uar-con: ')), 'module bị chặn vẫn có dòng lỗi mở đầu bằng khoá (app đang lọc theo tiền tố này)');
  for (const k of ['uar-goc', 'uar-con', 'uar-chau']) assert.equal(await reg(k), undefined, `${k} không vào sổ`);
});

test('L-UAR-3 cùng phiên bản khác băm: production từ chối, giữ băm cũ, chặn module cần nó; dev rehash như cũ', { skip }, async () => {
  const m = { manifest: { key: 'uar-bam', version: '1.0.0' } };
  const con = { manifest: { key: 'uar-bam-con', version: '1.0.0' }, requires: { modules: { 'uar-bam': '^1' } } };
  await L.installModules([m], opts({ hashOf: () => H('a') }));
  const r = await L.installModules([m, con], opts({ hashOf: () => H('b'), policy: 'production' }));
  assert.ok(r.errors.some((e) => /^uar-bam: .*MODULE_IMMUTABLE/.test(e)), r.errors.join('; '));
  assert.deepEqual(r.unchanged, []);
  assert.deepEqual(r.blocked, [{ key: 'uar-bam-con', by: ['uar-bam'] }]);
  assert.equal((await reg('uar-bam')).build_hash, H('a'), 'production không ghi băm mới');
  const d = await L.installModules([m], opts({ hashOf: () => H('b'), policy: 'dev' }));
  assert.deepEqual(d.unchanged, ['uar-bam']);
  const h = await reg('uar-bam');
  assert.equal(h.build_hash, H('b'));
  assert.deepEqual(h.history.map((x) => x.action), ['install', 'rehash']);
});

test('decideInstall — vector (hàm thuần, không cần CSDL)', () => {
  const r = { version: '1.0.0', build_hash: H('a') };
  const V = [
    [undefined, '1.0.0', H('a'), 'production', 'install'],
    [r, '1.1.0', H('b'), 'production', 'upgrade'],
    [r, '1.0.0', H('a'), 'production', 'unchanged'],
    [r, '1.0.0', H('b'), 'production', 'immutable'],
    [r, '1.0.0', H('b'), 'dev', 'rehash'],
    [{ version: '1.0.0', build_hash: null }, '1.0.0', H('a'), 'production', 'immutable'],
  ];
  for (const [row, ver, hash, pol, want] of V) assert.equal(L.decideInstall(row, ver, hash, pol), want, JSON.stringify({ row, ver, pol }));
});
