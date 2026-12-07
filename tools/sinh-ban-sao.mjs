#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-01 08:56 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4b — sinh tệp migration bảng bản sao cho app từ thực thể class 'replica' (replicaDdl của lõi).
// Lõi không tạo bảng lúc chạy (ADR-0001 D2): bảng bản sao là migration CỦA APP, sinh ra rồi duyệt trong PR như mọi migration.
//   node tools/sinh-ban-sao.mjs --module <tệp JS của app đã build> --out <thư mục migration của app> --so <số migration 4 chữ số>
//        ⇒ ghi <so>_<module>_ban_sao_<trục>.sql cho MỖI thực thể replica (nhiều thực thể ⇒ số tăng dần từ --so)
//   node tools/sinh-ban-sao.mjs --module … --out … --check
//        ⇒ so mọi tệp *_ban_sao_<trục>.sql đã có với khai báo hiện tại; lệch / thiếu ⇒ in tên tệp và thoát 1 (sửa tay migration sinh ra là lỗi)
// Số migration: giữ ở CLAIMS / sổ của app TRƯỚC khi sinh (L-90). Tệp đã áp lên CSDL thì không sinh đè — đổi khai báo ⇒ migration mới.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
const mod = opt('--module'), out = opt('--out'), so = opt('--so'), check = argv.includes('--check');
const here = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
if (!mod || !out || (!check && !/^\d{4}$/.test(so ?? ''))) {
  console.error('Dùng: node tools/sinh-ban-sao.mjs --module <tệp JS của app> --out <thư mục migration> (--so NNNN | --check)');
  process.exit(2);
}
await import(pathToFileURL(path.resolve(mod)).href); // module của app gọi defineEntity lúc nạp
const { listEntities } = await import(pathToFileURL(path.join(here, 'packages/platform/dist/entity/entity.js')).href);
const { replicaDdl } = await import(pathToFileURL(path.join(here, 'packages/platform/dist/entity/replica.js')).href);
const reps = listEntities().filter((e) => e.class === 'replica').sort((a, b) => a.key.localeCompare(b.key));
if (!reps.length) { console.error(`sinh-ban-sao: ${mod} không khai thực thể class 'replica' nào`); process.exit(2); }

const files = existsSync(out) ? readdirSync(out) : [];
let bad = 0;
reps.forEach((e, i) => {
  const suffix = `_${e.key.split('.')[0]}_ban_sao_${e.replica.axis}.sql`;
  const sql = replicaDdl(e);
  if (check) {
    const f = files.find((x) => x.endsWith(suffix));
    if (!f) { bad++; console.log(`✗ thiếu migration bản sao cho ${e.key} (*${suffix})`); return; }
    if (readFileSync(path.join(out, f), 'utf8') !== sql) { bad++; console.log(`✗ ${f} lệch khai báo hiện tại của ${e.key} — đừng sửa tay; khai báo đổi ⇒ migration MỚI`); return; }
    console.log(`✓ ${f}`);
    return;
  }
  const name = `${String(Number(so) + i).padStart(4, '0')}${suffix}`;
  if (files.some((x) => x.endsWith(suffix))) { bad++; console.log(`✗ đã có migration bản sao cho ${e.key} — không sinh đè (khai báo đổi ⇒ migration mới, xoá tệp cũ khỏi thư mục nếu chưa áp)`); return; }
  writeFileSync(path.join(out, name), sql);
  console.log(`ghi ${path.join(out, name)}`);
});
console.log(`sinh-ban-sao: ${reps.length} thực thể bản sao — ${bad ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
process.exit(bad ? 1 : 0);
