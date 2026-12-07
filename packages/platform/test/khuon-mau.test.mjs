// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — template drop-in (bizcity_template@1 0.1.0-draft; đặc tả DX/AX §5.4 mục 1, DX-AT-09 / DX-AT-11 phần khuôn):
//   khuôn trong repo đạt; tạo app = đúng tệp + thay tham số + ghi nguồn gốc, dry-run không ghi gì; mỗi phép kiểm TPL-1…7 từ chối có mã + cách sửa;
//   tìm / kiểm / tạo KHÔNG chạy mã của khuôn. Không cần CSDL (test nghiệm thu của app tạo ra chạy ở templates/*/test và examples/personal-assets/test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TOOL = path.join(ROOT, 'tools', 'opensilk-template.mjs');
const T = await import(new URL('../../../tools/opensilk-template.mjs', import.meta.url).href);
const MIN = path.join(ROOT, 'templates', 'minimal-app');

const tmp = () => mkdtempSync(path.join(tmpdir(), 'oc-tpl-'));
/** Bản sao của minimal-app để làm hỏng; `edit(dir, manifest)` sửa tệp / manifest; digest tính lại trừ khi keepDigest. */
function variant(edit = () => {}, { keepDigest = false } = {}) {
  const dir = path.join(tmp(), 'tpl'); cpSync(MIN, dir, { recursive: true });
  const f = path.join(dir, T.MANIFEST); const m = JSON.parse(readFileSync(f, 'utf8'));
  edit(dir, m);
  if (!keepDigest) { try { m.digest = T.computeDigest(dir, T.listFiles(dir, m)); } catch { /* lỗi đường dẫn: để phép kiểm báo */ } }
  writeFileSync(f, JSON.stringify(m, null, 2));
  return dir;
}
const code = async (p) => { try { await p; return 'OK'; } catch (e) { if (!(e instanceof T.TemplateError)) throw e; assert.ok(e.remedy, `${e.code} phải có cách sửa`); return e.code; } };

// [2026-12-07 08:35 PM Johnny Chu - Chu Hoàng Anh] L-194 — TPL-4 trong repo chỉ thẳng TỆP gây lệch (hai lần trong 2026-12-07: #469, #472 thêm / sửa tệp dưới test/ của
//   khuôn mà không ghi lại digest). Digest là một băm chung nên tự nó không biết tệp nào; trong repo có git: commit cuối ghi "digest" vào manifest → các tệp THUỘC khuôn
//   (listFiles) đổi từ đó, kể cả tệp mới chưa commit. Chỉ là lời nhắn của test; công cụ (dùng ngoài repo, không chắc có git) giữ nguyên.
function tpl4Hint(dir) {
  const rel = path.relative(ROOT, dir).split(path.sep).join('/');
  const cmd = `node tools/opensilk-template.mjs digest ${rel} --write`;
  const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' }).stdout ?? '';
  const since = git('log', '-1', '--format=%H', '-G', '"digest"', '--', `${rel}/${T.MANIFEST}`).trim();
  if (!since) return `${rel}: TPL-4 ⇒ xem lại thay đổi rồi chạy: ${cmd}`;
  let inTpl = null;
  try { inTpl = new Set(T.listFiles(dir, JSON.parse(readFileSync(path.join(dir, T.MANIFEST), 'utf8')))); } catch { /* manifest hỏng: không lọc */ }
  const changed = [...new Set([...git('diff', '--name-only', since, '--', rel).split('\n'), ...git('ls-files', '--others', '--exclude-standard', '--', rel).split('\n')])]
    .filter(Boolean).map((f) => f.slice(rel.length + 1)).filter((f) => f !== T.MANIFEST && (!inTpl || inTpl.has(f))).sort();
  return `${rel}: TPL-4 — digest ghi ở commit ${since.slice(0, 7)}; tệp khuôn đổi từ đó: ${changed.join(', ') || '(git không thấy — tệp đổi chưa lưu?)'} ⇒ xem lại rồi chạy: ${cmd}`;
}

test('khuôn trong repo: minimal-app + personal-assets hợp lệ, khớp lõi, digest đúng (đổi tệp khuôn ⇒ chạy `digest --write`)', async () => {
  const all = await T.listTemplates([path.join(ROOT, 'templates'), path.join(ROOT, 'examples')]);
  const ids = all.map((t) => `${t.id}:${t.ok ? 'ok' : t.error?.code ?? 'không khớp lõi'}`).sort();
  // [2026-12-06 01:48 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-6 — thêm template item-lifecycle-app vào sổ khuôn của repo (lane T chỉ sửa danh sách kỳ vọng này, không sửa công cụ)
  const why = all.filter((t) => t.error?.code === 'TPL-4').map((t) => tpl4Hint(t.dir)).join('\n'); // [2026-12-07 08:35 PM Johnny Chu - Chu Hoàng Anh] L-194 — lời nhắn chỉ tệp
  assert.deepEqual(ids, ['item-business-app:ok', 'item-lifecycle-app:ok', 'minimal-app:ok', 'personal-assets:ok'], why || 'lỗi TPL-4 ⇒ chạy: node tools/opensilk-template.mjs digest <thư mục> --write');
  const pa = await T.checkTemplate(path.join(ROOT, 'examples', 'personal-assets'));
  for (const f of ['approval.json', 'modules.lock.json', 'EVIDENCE.md']) assert.equal(pa.files.includes(f), false, `${f} là của bản đang chạy, không đi theo khuôn`);
});

test('tạo app: dry-run không ghi gì; tạo chép đúng files, thay {{appName}}, ghi nguồn gốc; tạo lần hai vào cùng chỗ ⇒ TPL-6 (không ghi đè)', async () => {
  const to = path.join(tmp(), 'so-ghi-chu');
  const plan = await T.createApp({ name: 'so-ghi-chu', template: 'minimal-app', to, dryRun: true, by: 'người thử' });
  assert.equal(existsSync(to), false, 'dry-run không tạo thư mục');
  assert.ok(plan.files.some((f) => f.file === 'README.md' && f.render));
  const r = await T.createApp({ name: 'so-ghi-chu', template: 'minimal-app', to, by: 'người thử', now: new Date('2026-12-04T00:00:00Z') });
  const got = readdirSync(to, { recursive: true }).map((x) => String(x).split(path.sep).join('/')).filter((x) => existsSync(path.join(to, x)) && !x.endsWith('/') && !readdirSync(path.dirname(path.join(to, x))).includes(undefined));
  for (const f of plan.files) assert.ok(got.includes(f.file), `thiếu ${f.file}`);
  assert.equal(got.includes(T.MANIFEST), false, 'manifest của khuôn không chép sang app');
  assert.match(readFileSync(path.join(to, 'README.md'), 'utf8'), /^# so-ghi-chu$/m);
  assert.equal(readFileSync(path.join(to, 'web', 'main.mjs'), 'utf8').includes('{{appName}}'), false);
  const lock = JSON.parse(readFileSync(path.join(to, T.LOCK), 'utf8'));
  assert.deepEqual({ ...lock, core: '·' }, { template: 'minimal-app', version: r.version, digest: r.lock.digest, source: 'hoanganh8389/open-silk', path: 'templates/minimal-app',
    params: { appName: 'so-ghi-chu' }, core: '·', createdAt: '2026-12-04T00:00:00.000Z', createdBy: 'người thử' });
  assert.equal(await code(T.createApp({ name: 'so-ghi-chu', template: 'minimal-app', to })), 'TPL-6');
});

test('từ chối có mã + cách sửa: manifest hỏng / trường lệnh / trường lạ (TPL-1), "..", tuyệt đối (TPL-2), lõi không khớp (TPL-3), digest (TPL-4), mã trỏ ra ngoài (TPL-5), tham số (TPL-7)', async () => {
  const create = (dir, extra = {}) => T.createApp({ name: 'app-thu', template: dir, to: path.join(tmp(), 'out'), ...extra });
  const broken = variant(); writeFileSync(path.join(broken, T.MANIFEST), '{ hỏng');
  assert.equal(await code(T.checkTemplate(broken)), 'TPL-1', 'manifest không phải JSON');
  assert.equal(await code(T.checkTemplate(variant((_d, m) => { m.scripts = { postinstall: 'node x.js' }; }))), 'TPL-1', 'R-TPL-6: không lệnh chạy lúc tạo');
  assert.equal(await code(T.checkTemplate(variant((_d, m) => { m.hooks = {}; }))), 'TPL-1');
  assert.equal(await code(T.checkTemplate(variant((_d, m) => { m.extra = 1; }))), 'TPL-1', 'trường lạ');
  assert.equal(await code(T.checkTemplate(variant((_d, m) => { m.files.push('../outside.txt'); }))), 'TPL-2');
  assert.equal(await code(T.checkTemplate(variant((_d, m) => { m.files.push(path.resolve('/etc/passwd')); }))), 'TPL-2');
  assert.equal(await code(T.checkTemplate(variant((_d, m) => { m.render = ['../../x']; }))), 'TPL-2');
  assert.equal(await code(create(variant((_d, m) => { m.compat.core = '^9.0.0'; }))), 'TPL-3');
  assert.equal(await code(T.checkTemplate(variant((d) => writeFileSync(path.join(d, 'module.mjs'), '// đổi sau khi ghi manifest\n', { flag: 'a' }), { keepDigest: true }))), 'TPL-4');
  assert.equal(await code(T.checkTemplate(variant((d) => writeFileSync(path.join(d, 'app.mjs'), "\nconst x = await import('../../packages/platform/dist/core/actions.js');\n", { flag: 'a' })))), 'TPL-5');
  assert.equal(await code(T.checkTemplate(variant((d) => writeFileSync(path.join(d, 'run.mjs'), "\nconst root = path.resolve(here, '..', '..');\n", { flag: 'a' })))), 'TPL-5');
  assert.equal(await code(T.checkTemplate(variant((d) => writeFileSync(path.join(d, 'test', 'x.test.mjs'), "import '../core.mjs';\n")))), 'OK', 'test/ lên một cấp vẫn trong khuôn');
  assert.equal(await code(create(MIN, { name: 'Tên Có Dấu' })), 'TPL-7');
  assert.equal(await code(create(variant((_d, m) => { m.params.push({ name: 'title', pattern: '^[A-Z]' }); }), { params: { title: 'thường' } })), 'TPL-7');
  assert.equal(await code(T.createApp({ name: 'app-thu', template: 'khong-co-khuon', to: path.join(tmp(), 'o') })), 'TPL-1');
});

test('liên kết tượng trưng trỏ ra ngoài khuôn ⇒ TPL-2', async (t) => {
  const outside = path.join(tmp(), 'secret.txt'); writeFileSync(outside, 'bí mật');
  let dir;
  try { dir = variant((d) => symlinkSync(outside, path.join(d, 'web', 'leak.txt'))); }
  catch (e) { if (e.code === 'EPERM') { t.skip('máy này không tạo được liên kết tượng trưng (Windows không bật developer mode) — ca này chưa chạy, KHÔNG tính đạt'); return; } throw e; }
  assert.equal(await code(T.checkTemplate(dir)), 'TPL-2');
});

test('R-TPL-1: tìm / kiểm / tạo không chạy một dòng mã nào của khuôn', async () => {
  const marker = path.join(tmp(), 'da-chay.txt');
  const bait = `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, 'mã khuôn đã chạy');\n`;
  const dir = variant((d) => { for (const f of ['module.mjs', 'app.mjs', 'run.mjs', 'core.mjs']) writeFileSync(path.join(d, f), bait + readFileSync(path.join(d, f), 'utf8')); });
  const reg = path.dirname(dir);
  await T.listTemplates([reg]);
  await T.checkTemplate(dir);
  await T.createApp({ name: 'app-thu', template: dir, to: path.join(tmp(), 'out') });
  assert.equal(existsSync(marker), false);
});

test('CLI: list có khuôn hỏng ⇒ mã thoát 1 + mã lỗi + cách sửa; create --json; sai lệnh ⇒ 2', () => {
  const bad = path.join(tmp(), 'reg'); mkdirSync(bad);
  cpSync(variant((_d, m) => { m.postinstall = 'x'; }), path.join(bad, 'hong'), { recursive: true });
  const cli = (args, env = {}) => spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60000 });
  const l = cli(['list'], { OPENSILK_TEMPLATES: bad });
  assert.equal(l.status, 1, l.stderr);
  assert.match(l.stdout, /✓ minimal-app/); assert.match(l.stdout, /✗ minimal-app .*TPL-1 .*postinstall/); assert.match(l.stdout, /→ bỏ trường "postinstall"/);
  const to = path.join(tmp(), 'cli-app');
  const c = cli(['create', 'cli-app', '--template', 'minimal-app', '--to', to, '--json', '--dry-run']);
  assert.equal(c.status, 0, c.stderr); assert.equal(JSON.parse(c.stdout).dryRun, true); assert.equal(existsSync(to), false);
  const r = cli(['create', 'Sai Ten', '--template', 'minimal-app', '--json']);
  assert.equal(r.status, 1); assert.equal(JSON.parse(r.stdout).error.code, 'TPL-7');
  assert.equal(cli(['khong-co-lenh']).status, 2);
});
