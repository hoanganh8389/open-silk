#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// @bizcity-layer platform
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P1 (ADR-0016 Q-EL-4) — chép schema + vector của bizcity_verification_run@1 từ bizcity-platform (nguồn chuẩn duy nhất)
//   thành BẢN GHIM trong @bizcity/testing/evidence, kèm băm để công cụ chạy ngoại tuyến. Cùng mẫu tools/uif-sync-golden.mjs.
//   node tools/el-sync-chuan.mjs [thư mục bizcity-platform]   # mặc định: $BIZCITY_PLATFORM_DIR hoặc ../bizcity-platform
//   node tools/el-sync-chuan.mjs --check                        # bản ghim khớp nguồn chưa (chỉ đọc); thoát 1 nếu lệch, 2 nếu không có nguồn
// Sửa chuẩn ở bizcity-platform trước (R-PLAT-7), rồi chạy lại tệp này. Không sửa tay tệp sinh ra.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

/** JSON chuẩn hoá: khoá sắp xếp, không khoảng trắng. Phải trùng canonicalSha của @bizcity/testing/evidence (test el-chuan đối chiếu). */
const canon = (v) => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v));
const canonicalSha = (v) => `sha256:${createHash('sha256').update(canon(v)).digest('hex')}`;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'packages/testing/src/evidence/chuan-ghim.ts');
const args = process.argv.slice(2);
const check = args.includes('--check');
const given = args.find((a) => !a.startsWith('--'));
const platform = given ? resolve(given) : process.env.BIZCITY_PLATFORM_DIR ?? resolve(ROOT, '..', 'bizcity-platform');
const S = join(platform, 'schema/verification-run/verification-run.schema.json');
const V = join(platform, 'schema/verification-run/vectors/verification-run.vectors.json');
const DOC = join(platform, 'docs/standard/BIZCITY-VERIFICATION-RUN-v1.md');
if (![S, V, DOC].every(existsSync)) { console.error(`Không thấy chuẩn bizcity_verification_run@1 ở ${platform} (đặt BIZCITY_PLATFORM_DIR hoặc truyền thư mục)`); process.exit(2); }
const strip = (o) => { const { $comment: _c, ...rest } = o; return rest; };
const schema = strip(JSON.parse(readFileSync(S, 'utf8')));
const vectors = strip(JSON.parse(readFileSync(V, 'utf8')));
const version = /\*\*Phiên bản:\*\*\s*([0-9][^\s·]*)/.exec(readFileSync(DOC, 'utf8'))?.[1] ?? '?';
// Từ khoá JSON Schema "items" trùng tên bảng 'items' mà tools/kiem-ranh-gioi.mjs (R-BANG) đo ⇒ gắn bỏ qua có lý do theo dòng (cơ chế sẵn có của bộ kiểm).
const ts = (o) => JSON.stringify(o, null, 2).replace(/^(\s*"items": .*)$/gm, '$1 // ranh-gioi: bỏ qua R-BANG — từ khoá JSON Schema, không phải bảng');
const body = `// @bizcity-layer P testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// TỆP SINH RA bởi tools/el-sync-chuan.mjs từ bizcity-platform schema/verification-run/ (bizcity_verification_run@1 ${version}) — KHÔNG sửa tay.
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P1 — bản ghim của chuẩn (ADR-0016 Q-EL-4): nguồn chuẩn là bizcity-platform; băm = sha256 của JSON chuẩn hoá (bỏ $comment, khoá sắp xếp).

export const VR_STANDARD = { id: 'bizcity_verification_run@1', version: ${JSON.stringify(version)}, source: 'hoanganh8389/bizcity-platform schema/verification-run/' } as const;
export const VR_SCHEMA_SHA256 = '${canonicalSha(schema)}';
export const VR_VECTORS_SHA256 = '${canonicalSha(vectors)}';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const VR_SCHEMA: any = ${ts(schema)};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const VR_VECTORS: any = ${ts(vectors)};
`;
const head = spawnSync('git', ['-C', platform, 'rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).stdout.trim() || '?';
if (check) {
  const cur = existsSync(OUT) ? readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
  if (cur !== body) { console.error(`LỆCH: ${OUT} khác chuẩn ở bizcity-platform @ ${head} — chạy node tools/el-sync-chuan.mjs`); process.exit(1); }
  console.log(`el-sync-chuan: khớp bizcity_verification_run@1 ${version} @ ${head} (schema ${canonicalSha(schema).slice(7, 19)}) — ĐẠT`);
  process.exit(0);
}
writeFileSync(OUT, body);
console.log(`đã ghi ${OUT} — bizcity_verification_run@1 ${version} @ ${head}`);
