// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-17 09:22 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07b — `migrate meta` trên repo tạm có git + thẻ phát hành thật:
//   since + sha256 lấy từ thẻ (tệp sửa sau khi phát hành ⇒ báo), tệp thiếu / thừa, thứ tự lệch, reversible cần tệp đảo, migration không đảo được
//   chưa phát hành cần kế hoạch có chủ duyệt, khoảng nâng cấp A → C, --write không bao giờ đổi mục đã phát hành; và hai tệp của lõi đúng như đĩa.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkMigrationMeta, compareVersions, CORE_MIGRATION_DIRS, latestRelease, META_FILE, migrationRange, stableTags, writeMigrationMeta } from '../src/migration-meta.mjs';
import { main } from '../src/cli.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const temps = [];
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(path.join(tmpdir(), 'oc-mig-')); temps.push(d); return d; };
const put = (dir, rel, body) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), body); };
const git = (dir, ...a) => { const r = spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const readMeta = (dir) => JSON.parse(readFileSync(path.join(dir, META_FILE), 'utf8'));
const saveMeta = (dir, meta) => writeFileSync(path.join(dir, META_FILE), `${JSON.stringify(meta, null, 2)}\n`);
const released = (dir) => latestRelease(stableTags(dir));

/** Repo tạm: db/migrations có 0001 (thẻ v1.0.0), 0002 (thẻ v1.1.0) và một bản thử v1.2.0-beta.1 (không tính là bản ổn định). */
function makeRepo() {
  const r = tmp();
  git(r, 'init', '-q'); git(r, 'config', 'user.email', 't@example.invalid'); git(r, 'config', 'user.name', 't'); git(r, 'config', 'core.autocrlf', 'false');
  put(r, 'db/migrations/0001_init.sql', 'CREATE TABLE a (id int);\n');
  git(r, 'add', '-A'); git(r, 'commit', '-q', '-m', 'one'); git(r, 'tag', 'v1.0.0');
  put(r, 'db/migrations/0002_more.sql', 'CREATE TABLE b (id int);\n');
  git(r, 'add', '-A'); git(r, 'commit', '-q', '-m', 'two'); git(r, 'tag', 'v1.1.0'); git(r, 'tag', 'v1.2.0-beta.1');
  return { root: r, dir: path.join(r, 'db', 'migrations') };
}
async function cli(argv, cwd) {
  let out = ''; let err = '';
  const code = await main(argv, { env: {}, cwd, stdout: (s) => { out += s; }, stderr: (s) => { err += s; } });
  return { code, out, err };
}

test('versions: pre-release sorts below its release; stable tags only; latest release', () => {
  assert.equal(compareVersions('0.8.0-beta.19', '0.8.0'), -1);
  assert.equal(compareVersions('0.8.0-beta.2', '0.8.0-beta.10'), -1);
  assert.equal(compareVersions('v0.9.4', '0.9.4'), 0);
  assert.equal(compareVersions('0.10.0', '0.9.9'), 1);
  assert.throws(() => compareVersions('next', '1.0.0'), /not a version/);
  const { dir } = makeRepo();
  assert.deepEqual(stableTags(dir), ['v1.0.0', 'v1.1.0']);
  assert.equal(released(dir), '1.1.0');
});

test('--write --from-tags: since is the first release with the file, sha256 is its content at that tag; check passes', () => {
  const { dir } = makeRepo();
  const w = writeMigrationMeta(dir, { fromTags: true, released: released(dir), tags: stableTags(dir) });
  assert.deepEqual([w.written, w.added], [true, ['0001_init.sql', '0002_more.sql']]);
  const meta = readMeta(dir);
  assert.deepEqual(meta.files.map((e) => [e.file, e.since, e.reversible]), [['0001_init.sql', '1.0.0', false], ['0002_more.sql', '1.1.0', false]]);
  const r = checkMigrationMeta(dir, { released: released(dir) });
  assert.deepEqual(r.errors, []);
  assert.deepEqual([r.files, r.irreversible.length, r.unreleased.length], [2, 2, 0]);
});

test('a released migration edited later is an error, and --write never takes the new content', () => {
  const { dir } = makeRepo();
  writeMigrationMeta(dir, { fromTags: true, released: released(dir), tags: stableTags(dir) });
  put(dir, '0001_init.sql', 'CREATE TABLE a (id int, x text);\n');
  const r = checkMigrationMeta(dir, { released: released(dir) });
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /0001_init\.sql: released in 1\.0\.0 but its content changed/);
  const w = writeMigrationMeta(dir, { released: released(dir) });
  assert.deepEqual(w.refreshed, []);
  assert.equal(checkMigrationMeta(dir, { released: released(dir) }).errors.length, 1, 'still an error after --write');
  // CRLF ⇒ LF is not an edit (same checksum as the runner)
  put(dir, '0001_init.sql', 'CREATE TABLE a (id int);\r\n');
  assert.deepEqual(checkMigrationMeta(dir, { released: released(dir) }).errors, []);
});

test('a file edited after its release but before the first --from-tags write: the release content is recorded, so the edit shows', () => {
  const { dir } = makeRepo();
  put(dir, '0002_more.sql', 'CREATE TABLE b (id int, changed int);\n');
  writeMigrationMeta(dir, { fromTags: true, released: released(dir), tags: stableTags(dir) });
  const r = checkMigrationMeta(dir, { released: released(dir) });
  assert.deepEqual(r.errors.map((e) => e.split(':')[0]), ['0002_more.sql']);
  assert.match(r.errors[0], /released in 1\.1\.0 but its content changed/);
});

test('missing meta, unlisted file, listed-but-missing file, duplicate, bad fields', () => {
  const { dir } = makeRepo();
  assert.match(checkMigrationMeta(dir, { released: '1.1.0' }).errors[0], /migrations\.meta\.json is missing/);
  writeMigrationMeta(dir, { fromTags: true, released: '1.1.0', tags: stableTags(dir) });
  put(dir, '0003_new.sql', 'SELECT 1;\n');
  const meta = readMeta(dir);
  meta.files.push({ file: '0009_gone.sql', since: '1.1.0', reversible: false, sha256: 'x' }, { ...meta.files[0] }, { file: 'notes.txt', since: 'soon', reversible: 'no' });
  saveMeta(dir, meta);
  const errs = checkMigrationMeta(dir, { released: '1.1.0' }).errors.join('\n');
  for (const re of [/0003_new\.sql: on disk but not in/, /0009_gone\.sql: listed but the file does not exist/, /0001_init\.sql: listed twice/, /notes\.txt: not a NNNN_name\.sql/, /since "soon" is not a version/, /reversible must be true or false/]) assert.match(errs, re);
  saveMeta(dir, { format: 'something@9', files: [] });
  assert.match(checkMigrationMeta(dir, { released: '1.1.0' }).errors[0], /expected bizcity_migrations@0/);
});

test('versions must follow file order', () => {
  const { dir } = makeRepo();
  writeMigrationMeta(dir, { fromTags: true, released: '1.1.0', tags: stableTags(dir) });
  const meta = readMeta(dir); meta.files[0].since = '1.1.0'; meta.files[1].since = '1.0.0'; saveMeta(dir, meta);
  assert.ok(checkMigrationMeta(dir, { released: '1.1.0' }).errors.some((e) => /0002_more\.sql: since 1\.0\.0 is older than 0001_init\.sql/.test(e)));
});

test('reversible: true needs an existing undo script outside the NNNN_ pattern', () => {
  const { dir } = makeRepo();
  writeMigrationMeta(dir, { fromTags: true, released: '1.1.0', tags: stableTags(dir) });
  const meta = readMeta(dir); meta.files[1].reversible = true; saveMeta(dir, meta);
  assert.match(checkMigrationMeta(dir, { released: '1.1.0' }).errors[0], /reversible: true needs "down"/);
  meta.files[1].down = '0003_undo.sql'; put(dir, '0003_undo.sql', 'DROP TABLE b;\n'); saveMeta(dir, meta);
  assert.ok(checkMigrationMeta(dir, { released: '1.1.0' }).errors.some((e) => /0002_more\.sql: reversible: true needs "down"/.test(e)), "an undo script the runner would pick up is refused");
  rmSync(path.join(dir, '0003_undo.sql'));
  meta.files[1].down = 'down/0002_more.sql'; put(dir, 'down/0002_more.sql', 'DROP TABLE b;\n'); saveMeta(dir, meta);
  const r = checkMigrationMeta(dir, { released: '1.1.0' });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.irreversible, ['0001_init.sql']);
});

// [2026-12-22 09:36 PM Johnny Chu - Chu Hoàng Anh] MIG-AFTER (L-236) — `after` chỉ nhận tệp có thật, cùng thư mục, đứng trước; --write giữ nguyên `after`
test('after: an earlier existing file only; anything else is an error; --write keeps it', () => {
  const { dir } = makeRepo();
  writeMigrationMeta(dir, { fromTags: true, released: '1.1.0', tags: stableTags(dir) });
  const meta = readMeta(dir);
  for (const [v, ok] of [[['0001_init.sql'], true], [[], false], ['0001_init.sql', false], [['0002_more.sql'], false], [['0009_khong_co.sql'], false], [['x.sql'], false]]) {
    meta.files[1].after = v; saveMeta(dir, meta);
    const errs = checkMigrationMeta(dir, { released: '1.1.0' }).errors.filter((e) => /after/.test(e));
    assert.equal(errs.length === 0, ok, `${JSON.stringify(v)}: ${errs.join('; ')}`);
  }
  meta.files[1].after = ['0001_init.sql']; saveMeta(dir, meta);
  writeMigrationMeta(dir, { released: '1.1.0' });
  assert.deepEqual(readMeta(dir).files[1].after, ['0001_init.sql']);
});

test('an irreversible migration not released yet needs an owner-approved plan: a warning by default, an error with strict', () => {
  const { root, dir } = makeRepo();
  writeMigrationMeta(dir, { fromTags: true, released: '1.1.0', tags: stableTags(dir) });
  put(dir, '0003_drop_col.sql', 'ALTER TABLE a DROP COLUMN x;\n');
  const w = writeMigrationMeta(dir, { since: '1.2.0', released: '1.1.0' });
  assert.deepEqual(w.added, ['0003_drop_col.sql']);
  const before = checkMigrationMeta(dir, { released: '1.1.0' });
  assert.deepEqual(before.unreleased, ['0003_drop_col.sql']);
  assert.deepEqual(before.errors, [], 'default: allowed, with a warning');
  assert.match(before.warnings[0], /0003_drop_col\.sql: irreversible and not released yet — needs an owner-approved plan/);
  const strict = (d) => checkMigrationMeta(d, { released: '1.1.0', strict: true });
  assert.equal(strict(dir).errors.length, 1);
  assert.match(strict(dir).errors[0], /0003_drop_col\.sql: irreversible and not released yet — needs an owner-approved plan/);
  const meta = readMeta(dir);
  meta.files[2].approval = { plan: '../../docs/plan-0003.md', approved_by: 'owner', approved_at: '2026-12-17' };
  saveMeta(dir, meta);
  assert.match(strict(dir).errors[0], /needs an owner-approved plan/, 'the plan file must exist');
  put(root, 'docs/plan-0003.md', '# plan\n');
  assert.deepEqual(strict(dir).errors, []);
  assert.deepEqual(checkMigrationMeta(dir, { released: '1.1.0' }).warnings, []);
  meta.files[2].approval.approved_by = ' '; saveMeta(dir, meta);
  assert.equal(strict(dir).errors.length, 1, 'blank approver is not an approval');
  // unknown release (not a git checkout): no approval check, but a warning says so
  const unknown = checkMigrationMeta(dir, {});
  assert.deepEqual(unknown.errors, []);
  assert.match(unknown.warnings[0], /release tags unknown/);
  // an unreleased file's sha256 follows its edits on --write
  put(dir, '0003_drop_col.sql', 'ALTER TABLE a DROP COLUMN IF EXISTS x;\n');
  assert.match(checkMigrationMeta(dir, {}).errors[0], /sha256 is stale/);
  assert.deepEqual(writeMigrationMeta(dir, { released: '1.1.0' }).refreshed, ['0003_drop_col.sql']);
});

test('a deliberate change to a released file: accepted_changes with the current sha256 and a reason is a warning, anything less stays an error', () => {
  const { dir } = makeRepo();
  writeMigrationMeta(dir, { fromTags: true, released: '1.1.0', tags: stableTags(dir) });
  put(dir, '0001_init.sql', '-- comment added later\nCREATE TABLE a (id int);\n');
  const now = checkMigrationMeta(dir, { released: '1.1.0' }).errors[0].match(/"sha256": "([0-9a-f]{64})"/)[1];
  const meta = readMeta(dir);
  for (const [accepted, isOk] of [[[{ sha256: now, reason: ' ' }], false], [[{ sha256: 'f'.repeat(64), reason: 'old' }], false], [{ sha256: now, reason: 'x' }, false], [[{ sha256: now, reason: 'comment only, runner accepts it' }], true]]) {
    meta.files[0].accepted_changes = accepted; saveMeta(dir, meta);
    const r = checkMigrationMeta(dir, { released: '1.1.0', strict: true });
    assert.equal(r.errors.length, isOk ? 0 : 1, JSON.stringify(accepted));
    if (isOk) assert.match(r.warnings[0], /0001_init\.sql: changed after its release 1\.0\.0, accepted: comment only, runner accepts it/);
  }
  const w = writeMigrationMeta(dir, { released: '1.1.0' });
  assert.deepEqual(w.refreshed, [], '--write keeps the release sha256');
  assert.equal(readMeta(dir).files[0].sha256 === now, false);
});

test('--write never replaces a broken or foreign migrations.meta.json', () => {
  const { dir } = makeRepo();
  for (const body of ['{ not json', '{"format":"other@1","files":[]}\n']) {
    writeFileSync(path.join(dir, META_FILE), body);
    const w = writeMigrationMeta(dir, { fromTags: true, released: '1.1.0', tags: stableTags(dir) });
    assert.equal(w.written, false);
    assert.ok(w.error);
    assert.equal(readFileSync(path.join(dir, META_FILE), 'utf8'), body, 'file left as it was');
  }
});

test('a new file with no tag and no --since is not written', () => {
  const { dir } = makeRepo();
  writeMigrationMeta(dir, { fromTags: true, released: '1.1.0', tags: stableTags(dir) });
  put(dir, '0003_new.sql', 'SELECT 1;\n');
  const w = writeMigrationMeta(dir, { released: '1.1.0' });
  assert.deepEqual([w.written, w.missing], [false, ['0003_new.sql']]);
  assert.equal(readMeta(dir).files.length, 2);
});

test('range A → C: files with A < since ≤ C and which of them are irreversible', () => {
  const { dir } = makeRepo();
  writeMigrationMeta(dir, { fromTags: true, released: '1.1.0', tags: stableTags(dir) });
  assert.deepEqual(migrationRange(dir, '1.0.0', '1.1.0'), { dir, files: ['0002_more.sql'], irreversible: ['0002_more.sql'] });
  assert.deepEqual(migrationRange(dir, '0.9.0', '1.1.0').files, ['0001_init.sql', '0002_more.sql']);
  assert.deepEqual(migrationRange(dir, '1.1.0', '1.2.0').files, []);
  assert.deepEqual(migrationRange(dir, '1.0.0-beta.3', '1.0.0').files, ['0001_init.sql'], 'a beta pin is below its release');
});

test('CLI: migrate meta exit 0 when clean, exit 1 with every problem listed, --from/--to printed', async () => {
  const { root, dir } = makeRepo();
  let r = await cli(['migrate', 'meta', '--dir', 'db/migrations', '--write', '--from-tags'], root);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /wrote .*: 2 added/);
  r = await cli(['migrate', 'meta', '--dir', 'db/migrations', '--from', 'v1.0.0', '--to', '1.1.0'], root);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /1\.0\.0 → 1\.1\.0: 1 file\(s\) to run: 0002_more\.sql/);
  assert.match(r.out, /irreversible .*: 0002_more\.sql/);
  r = await cli(['migrate', 'meta', '--dir', 'db/migrations', '--from', '1.0.0'], root);
  assert.equal(r.code, 2);
  put(dir, '0001_init.sql', 'DROP TABLE a;\n');
  put(dir, '0003_new.sql', 'SELECT 1;\n');
  r = await cli(['migrate', 'meta', '--dir', 'db/migrations', '--json'], root);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.out);
  assert.equal(j.error.code, 'UIU_MIGRATION_META_INVALID');
  assert.equal(j.error.details.results[0].errors.length, 2);
  r = await cli(['migrate', 'meta', '--dir', 'db/migrations', '--write'], root);
  assert.equal(r.code, 2, 'no version for the new file');
  assert.match(r.err, /no version for 0003_new\.sql — pass --since <version>/);
});

test('the core: both migration folders have migrations.meta.json and it matches the files on disk', () => {
  for (const rel of CORE_MIGRATION_DIRS) {
    const r = checkMigrationMeta(path.join(ROOT, rel), { released: undefined });
    assert.deepEqual(r.errors, [], `${rel}: ${r.errors.join('; ')}`);
    assert.ok(r.files > 0);
  }
});
