// [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 8 (Trust T02 — DB Lean v0) — mỗi quy tắc bắt đúng chỗ vi phạm trên Postgres thật, và KHÔNG báo nhầm ca sạch:
//   chỉ mục trùng hệt · chỉ mục tiền tố thừa (không tính duy nhất / khác điều kiện / khác opclass) · khoá ngoại không chỉ mục (có chỉ mục đúng cột đầu ⇒ sạch) ·
//   bảng không khoá chính · tenant_id cho phép NULL.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlTrong, skip } from './_csdl.mjs';

const url = await csdlTrong('oc_t_lean_check');
const L = await import('../dist/db/lean-check.js');
let c;
after(async () => { await c?.end(); });

test('DB Lean v0: bắt đúng 5 loại, không báo ca sạch; key ổn định + dấu vân theo định nghĩa', { skip }, async () => {
  c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query(`
    CREATE TABLE cha (id bigint PRIMARY KEY, tenant_id bigint NOT NULL);
    CREATE TABLE con_tot (id bigint PRIMARY KEY, tenant_id bigint NOT NULL, cha_id bigint REFERENCES cha(id));
    CREATE INDEX con_tot_cha ON con_tot (cha_id, id);
    CREATE TABLE con_xau (id bigint PRIMARY KEY, tenant_id bigint, cha_id bigint REFERENCES cha(id), ten text, ma text);
    CREATE INDEX con_xau_ten ON con_xau (ten);
    CREATE INDEX con_xau_ten_2 ON con_xau (ten);
    CREATE INDEX con_xau_ten_ma ON con_xau (ten, ma);
    CREATE UNIQUE INDEX con_xau_ma_u ON con_xau (ma);
    CREATE INDEX con_xau_ma_ten ON con_xau (ma, ten);
    CREATE INDEX con_xau_ma_loc ON con_xau (ma) WHERE ten IS NOT NULL;
    CREATE INDEX con_xau_ten_pat ON con_xau (ten text_pattern_ops);
    CREATE TABLE nhat_ky (luc timestamptz, noi_dung text);`);
  const f = await L.leanCheck(c);
  assert.deepEqual(f.map((x) => x.key), [
    'LEAN-1.trung con_xau con_xau_ten_2',
    'LEAN-2.tien-to con_xau con_xau_ten',
    'LEAN-2.tien-to con_xau con_xau_ten_2',
    'LEAN-3.fk-khong-cm con_xau con_xau_cha_id_fkey',
    'LEAN-4.khong-pk nhat_ky pk',
    'LEAN-5.tenant-null con_xau tenant_id',
  ], 'không báo: chỉ mục duy nhất là tiền tố, chỉ mục có điều kiện khác, opclass khác, khoá ngoại có chỉ mục đúng cột đầu, tenant_id NOT NULL');
  assert.match(f.find((x) => x.rule === 'LEAN-1.trung').detail, /trùng hệt con_xau_ten:/);
  assert.match(f.find((x) => x.rule === 'LEAN-3.fk-khong-cm').detail, /FOREIGN KEY \(cha_id\) REFERENCES cha\(id\)/);
  assert.ok(f.every((x) => /^[0-9a-f]{12}$/.test(x.fp)));
  assert.deepEqual((await L.leanCheck(c)).map((x) => `${x.key}#${x.fp}`), f.map((x) => `${x.key}#${x.fp}`), 'chạy lại cho cùng kết quả');
  await c.query('CREATE INDEX con_xau_cha ON con_xau (cha_id)');
  assert.ok(!(await L.leanCheck(c)).some((x) => x.rule === 'LEAN-3.fk-khong-cm'), 'thêm chỉ mục cho khoá ngoại ⇒ hết báo');
});

// [2026-12-05 02:28 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 8 — tools/kiem-lean.mjs trên migration lõi thật: --check chỉ chặn phát hiện MỚI (sổ nợ khớp); --strict chặn MỌI phát hiện
// [2026-12-05 03:11 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 9 — test dùng SỔ NỢ RIÊNG (--no): không phụ thuộc lane khác vừa thêm bảng trên main (USERS-CORE 0021 thêm 4 khoá ngoại
//   không chỉ mục ⇒ bản cũ của test này đỏ vì việc của lane khác). Kiểm đúng ngữ nghĩa: sổ đủ ⇒ --check ĐẠT; bớt một mục ⇒ phát hiện đó là MỚI ⇒ KHÔNG ĐẠT.
test('kiem-lean trên lõi thật: --check chỉ chặn phát hiện MỚI so với sổ nợ; --strict chặn mọi phát hiện', { skip, timeout: 300_000 }, async () => {
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const { mkdtempSync, readFileSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const pathMod = (await import('node:path')).default;
  const TOOL = fileURLToPath(new URL('../../../tools/kiem-lean.mjs', import.meta.url));
  const no = pathMod.join(mkdtempSync(pathMod.join(tmpdir(), 'kiem-lean-')), 'no.json');
  const run = (...a) => spawnSync(process.execPath, [TOOL, '--no', no, ...a], { encoding: 'utf8', env: process.env, timeout: 250_000 });
  const ghi = run('--ghi');
  const n = Number(/kiem-lean: (\d+) phát hiện/.exec(ghi.stdout)?.[1]);
  assert.ok(n >= 0, ghi.stdout + ghi.stderr);
  const ck = run('--check');
  assert.equal(ck.status, 0, ck.stdout); assert.match(ck.stdout, new RegExp(`sổ nợ ${n} · mới 0 — ĐẠT`));
  const st = run('--strict');
  assert.equal(st.status, n > 0 ? 1 : 0, st.stdout);
  if (n > 0) {
    const known = JSON.parse(readFileSync(no, 'utf8')).known;
    writeFileSync(no, JSON.stringify({ known: known.slice(1) }));
    const thieu = run('--check');
    assert.equal(thieu.status, 1, 'bớt một mục khỏi sổ ⇒ phát hiện đó là MỚI'); assert.match(thieu.stdout, /mới 1 — KHÔNG ĐẠT/);
  }
});
