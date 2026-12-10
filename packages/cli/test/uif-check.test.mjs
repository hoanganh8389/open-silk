// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-10 06:48 PM Johnny Chu - Chu Hoàng Anh] UIF-CLI-1 — `bizcity uif check`, tiến trình thật, KHÔNG CSDL: app đúng qua; ghi thẳng trạng thái bị bắt (thoát 1,
//   khuôn lỗi của API); --write lập sổ nợ rồi lần sau qua; ghi sổ làm TĂNG bị từ chối; thiếu bộ kiểm bizcity-platform ⇒ AC-1.strict SKIP, không PASS; dùng sai ⇒ 2.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');
const FX = path.join(HERE, '..', '..', '..', 'tools', 'fixtures', 'uif-ung-dung');

let TMP, env;
function cli(args, { json = true } = {}) {
  const r = spawnSync(process.execPath, [BIN, 'uif', 'check', ...args, ...(json ? ['--json'] : [])], { cwd: TMP, env, encoding: 'utf8', timeout: 60_000 });
  let res = null; if (json) { try { res = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { res = null; } }
  return { status: r.status, res, out: r.stdout, err: r.stderr };
}

before(() => {
  TMP = mkdtempSync(path.join(HERE, '.tmp-uif-check-'));
  env = { ...process.env };
  delete env.BIZCITY_PLATFORM_DIR; // kết quả không phụ thuộc máy có bizcity-platform hay không
});
after(() => rmSync(TMP, { recursive: true, force: true }));

test('app đúng: ĐẠT, thoát 0; thiếu bộ kiểm bizcity-platform ⇒ AC-1.strict SKIP (không PASS)', () => {
  const r = cli(['--app', path.join(FX, 'dung')]);
  assert.equal(r.status, 0, r.err);
  assert.equal(r.res.ok, true);
  assert.equal(r.res.data.total, 0);
  assert.equal(r.res.data.skips, 1);
  assert.ok(r.res.data.lines.some((l) => /^· AC-1\.strict/.test(l)), 'AC-1.strict phải là SKIP');
  assert.match(r.res.data.summary, /^kiem-uif-ung-dung: .*SKIP không phải PASS/);
});

test('ghi thẳng trạng thái vật phẩm: thoát 1, mã CLI_UIF_FAILED, chi tiết chỉ đúng tệp; chế độ người đọc in đủ các cổng', () => {
  const r = cli(['--app', path.join(FX, 'sai-ghi-tat')]);
  assert.equal(r.status, 1);
  assert.equal(r.res.ok, false);
  assert.equal(r.res.error.code, 'CLI_UIF_FAILED');
  assert.deepEqual(Object.keys(r.res.error.details.found), ['AC-3']);
  assert.equal(r.res.error.details.found['AC-3']['src/ghi-tat.mjs'], 1);
  const h = cli(['--app', path.join(FX, 'sai-ghi-tat')], { json: false });
  assert.equal(h.status, 1);
  assert.match(h.out, /✗ AC-3 .*TĂNG\/MỚI ở src\/ghi-tat\.mjs: 1 \(sổ nợ 0\)/);
  assert.match(h.err, /CLI_UIF_FAILED/);
});

test('--write lập sổ nợ lần đầu ⇒ lần sau qua; thêm chỗ ghi thẳng ⇒ không ghi (sổ sẽ tăng), kể cả --write', () => {
  const app = path.join(TMP, 'app');
  cpSync(path.join(FX, 'sai-ghi-tat'), app, { recursive: true });
  const w = cli(['--app', app, '--write']);
  assert.equal(w.status, 0, w.err);
  assert.equal(w.res.data.written.first, true);
  assert.ok(existsSync(path.join(app, 'bizcity.uif-no.json')));
  assert.equal(cli(['--app', app]).status, 0, 'đúng mức sổ nợ ⇒ qua');
  writeFileSync(path.join(app, 'src', 'them.mjs'), "export const t = (db, id) => db.query(`UPDATE app_items SET status = 'lost' WHERE id = $1`, [id]);\n");
  assert.equal(cli(['--app', app]).status, 1, 'tăng ⇒ chặn');
  const grow = cli(['--app', app, '--write']);
  assert.equal(grow.status, 1);
  assert.equal(grow.res.error.code, 'UIF_LEDGER_WOULD_GROW');
  assert.equal(JSON.parse(readFileSync(path.join(app, 'bizcity.uif-no.json'), 'utf8'))['AC-3']['src/them.mjs'], undefined, 'sổ không bị ghi');
  assert.equal(cli(['--app', app, '--write', '--allow-increase']).status, 0, 'chủ duyệt thì ghi được');
});

test('bộ nạp của lõi có module ⇒ AC-6 qua; không có module ⇒ AC-6 chặn', () => {
  assert.equal(cli(['--app', path.join(FX, 'dung-nap-tep')]).status, 0);
  const r = cli(['--app', path.join(FX, 'sai-nap-tep-khong-module')]);
  assert.equal(r.status, 1);
  assert.ok(r.res.error.details.lines.some((l) => /^✗ AC-6\.step-event/.test(l)));
});

test('dùng sai: đối số thừa / thư mục không có ⇒ thoát 2', () => {
  assert.equal(cli(['thua']).status, 2);
  assert.equal(cli(['--app', path.join(TMP, 'khong-co')]).status, 2);
});
