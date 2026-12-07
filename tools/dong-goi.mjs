// [2026-11-24 06:31 PM Johnny Chu - Chu Hoàng Anh] P2b-5 — đóng gói @bizcity/contracts + @bizcity/platform thành tệp .tgz để đính kèm GitHub Release (chủ chốt 2026-11-24:
//   phát hành bằng Release, giữ tên @bizcity/*, không cần tổ chức / token; đổi sang registry sau chỉ sửa dòng phiên bản ở app).
// Dùng: node tools/dong-goi.mjs <phiên-bản> [thư-mục-ra]   (vd 0.2.0 dist-release) — chạy SAU pnpm run build.
// - Phiên bản phải khớp package.json của mọi gói (tag v0.2.0 ⇒ 0.2.0).
// - Lúc đóng gói, phụ thuộc @bizcity/* của mỗi gói trỏ sang URL tệp của CÙNG bản Release (không có registry); xong trả lại nguyên tệp.
// Không phụ thuộc gói ngoài (R-PLAT-5).
// [2026-11-29 03:15 PM Johnny Chu - Chu Hoàng Anh] S004-W2-6 (phát hành 0.7.0) — đóng đủ 5 gói theo thứ tự phụ thuộc: contracts → accounting-contracts, platform → module-sdk;
//   web-shell (lane T, chỉ phụ thuộc react làm peer). Thay phụ thuộc @bizcity/* (kể cả workspace:*) bằng URL cùng bản.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// [2026-11-27 11:31 PM Johnny Chu - Chu Hoàng Anh] C2 — dời từ bizcity-platform sang open-core; Release ở repo open-core
const REPO = 'hoanganh8389/open-silk'; // [2026-11-29 09:38 PM Johnny Chu - Chu Hoàng Anh] BRAND — repo đổi tên open-core → open-silk (tên cũ GitHub tự chuyển hướng)
// [2026-11-29 09:44 PM Johnny Chu - Chu Hoàng Anh] S004 cổng ② — `--goc <tiền tố>`: phụ thuộc @bizcity/* giữa các gói trỏ `<tiền tố><tệp>` thay URL Release
//   (ma trận làn tgz: `file:<thư mục ra>/` — không thì gói lồng tải bản Release CŨ về, hai bản lõi trong một app).
const gi = process.argv.indexOf('--goc'); const GOC = gi > 0 ? process.argv[gi + 1] : null;
const FLAGS = ['--goc', '--cho-phep-pha-api']; // cờ có giá trị (bỏ khỏi tham số vị trí)
const [ver, outArg = 'dist-release'] = process.argv.slice(2).filter((x, i, a) => !FLAGS.includes(x) && !FLAGS.includes(a[i - 1]));
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(ver ?? '')) { console.error('Cần phiên bản dạng 0.2.0'); process.exit(2); }
// [2026-12-07 08:10 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-10 — cổng phát hành: bề mặt API app thật đang dùng (docs/scoreboard/api-surface.json) không được phá vỡ im lặng.
//   Phá vỡ ⇒ dừng, trừ khi người phát hành ghi lý do: `--cho-phep-pha-api "<lý do>"` (ghi vào release note). Chủ ý đổi API: chạy api-surface --write, rà diff trong PR.
{
  const ri = process.argv.indexOf('--cho-phep-pha-api');
  const why = ri > 0 ? process.argv[ri + 1] : null;
  const tool = path.join(path.dirname(fileURLToPath(import.meta.url)), 'api-surface.mjs');
  try { execFileSync(process.execPath, [tool, '--check'], { stdio: 'inherit' }); }
  catch {
    if (!why) { console.error('Dừng: bề mặt API có thay đổi phá vỡ (xem trên). Sửa lại, hoặc chạy lại với --cho-phep-pha-api "<lý do>" và ghi lý do vào release note.'); process.exit(1); }
    console.warn(`Cho phép phá vỡ API: ${why}`);
  }
}

/** Thứ tự đóng gói = thứ tự phụ thuộc (gói sau chỉ cần URL của gói trước). */
// [2026-11-29 11:39 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.7.1 — thêm @bizcity/catalog (Common Catalog, lane T; phụ thuộc contracts + platform + module-sdk)
// [2026-12-05 05:17 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 (0.8.0-beta.3) — gói @bizcity/accounting-contracts thôi phát hành (open-ketoan đã có @ketoan/contracts riêng)
// [2026-12-07 10:53 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) — phát hành 0.8.0-beta.10 — thêm @bizcity/cli (ADR-0014, ca cll:0002; phụ thuộc server ⇒ đứng sau server). cli là .mjs chạy thẳng, không có bước build.
const PACKAGES = ['contracts', 'platform', 'module-sdk', 'server', 'testing', 'catalog', 'web-shell', 'cli'];
// [2026-12-05 10:15 PM Johnny Chu - Chu Hoàng Anh] UAR-03 — thêm @bizcity/testing (phụ thuộc server; app chỉ khai ở devDependencies)
// [2026-12-05 05:40 PM Johnny Chu - Chu Hoàng Anh] UAR-01 — thêm @bizcity/server (phụ thuộc platform) vào gói phát hành, sau module-sdk theo thứ tự phụ thuộc

const out = path.resolve(outArg);
mkdirSync(out, { recursive: true });
const pkgPath = (name) => path.join('packages', name, 'package.json');
const read = (name) => JSON.parse(readFileSync(pkgPath(name), 'utf8'));
for (const n of PACKAGES) {
  const v = read(n).version;
  if (v !== ver) { console.error(`packages/${n}/package.json đang ${v}, tag là ${ver} — nâng phiên bản trước.`); process.exit(2); }
  // [2026-12-07 10:53 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) — phát hành 0.8.0-beta.10 — chỉ gói có script build mới phải có dist (cli không build)
  if (read(n).scripts?.build && !existsSync(path.join('packages', n, 'dist'))) { console.error(`Chưa build packages/${n} (thiếu dist) — chạy pnpm run build.`); process.exit(2); }
}

// [2026-12-05 06:07 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 (0.8.0-beta.3) — dist mồ côi: tsc không xoá tệp .js / .d.ts của nguồn đã xoá ⇒ gói tgz mang theo mã cũ (thử beta.3 thấy 39 tệp dist/ketoan-legacy…) dù src đã bỏ.
//   Mỗi tệp dist/**/*.js phải có nguồn src/**/*.ts(x) (hoặc .js) tương ứng; thiếu ⇒ dừng, bảo xoá dist rồi build lại.
const orphans = [];
const walkDist = (d, base, out = []) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walkDist(p, base, out); else if (/\.js$/.test(e.name)) out.push(path.relative(base, p)); } return out; };
for (const n of PACKAGES) {
  const dist = path.join('packages', n, 'dist'), src = path.join('packages', n, 'src');
  if (!existsSync(src) || !existsSync(dist)) continue; // gói chỉ phát hành dist, không có nguồn (hoặc không build, như cli): không đối chiếu
  for (const rel of walkDist(dist, dist)) {
    const stem = rel.replace(/\.js$/, '');
    if (!['.ts', '.tsx', '.js', '.mjs', '.cjs'].some((x) => existsSync(path.join(src, stem + x)))) orphans.push(`packages/${n}/dist/${rel}`);
  }
}
if (orphans.length) { console.error(['dist còn ' + orphans.length + ' tệp không có nguồn (nguồn đã xoá, tsc không dọn):', ...orphans.slice(0, 8).map((x) => '  ' + x), 'Xoá thư mục dist của gói rồi chạy lại pnpm run build.'].join('\n')); process.exit(2); }

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const pack = (name) => execFileSync(npm, ['pack', '--pack-destination', out, '--json'], { cwd: path.join('packages', name), encoding: 'utf8', shell: process.platform === 'win32' });
const url = (file) => (GOC ? `${GOC}${file}` : `https://github.com/${REPO}/releases/download/v${ver}/${file}`);

/** Bỏ một điều kiện khỏi exports (đệ quy qua mọi mục con). */
const dropCondition = (e, cond) => (e && typeof e === 'object' && !Array.isArray(e) ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== cond).map(([k, v]) => [k, dropCondition(v, cond)])) : e);
const originals = Object.fromEntries(PACKAGES.map((n) => [n, readFileSync(pkgPath(n), 'utf8')]));
const files = {};
try {
  for (const n of PACKAGES) {
    const p = JSON.parse(originals[n]);
    for (const field of ['dependencies', 'peerDependencies']) {
      for (const dep of Object.keys(p[field] ?? {})) {
        if (!dep.startsWith('@bizcity/')) continue;
        const src = dep.slice('@bizcity/'.length);
        if (!files[src]) throw new Error(`${n} phụ thuộc ${dep} nhưng ${dep} chưa đóng gói trước (sửa thứ tự PACKAGES)`);
        p[field][dep] = url(files[src]);
      }
    }
    // [2026-11-29 10:21 PM Johnny Chu - Chu Hoàng Anh] S004 cổng ② — BỎ điều kiện `development` khỏi exports của gói phát hành: nó trỏ ./src/*.ts (chỉ cho workspace
    //   open-core). App chạy với điều kiện development (vitest của open-ketoan) sẽ nhận .ts nằm trong node_modules ⇒ Node từ chối ("Stripping types is currently
    //   unsupported for files under node_modules") ⇒ 362 / 396 tệp test của open-ketoan hỏng lúc nạp. Bản 0.7.0 đã phát hành mang lỗi này.
    p.exports = dropCondition(p.exports, 'development');
    writeFileSync(pkgPath(n), JSON.stringify(p, null, 2) + '\n');
    files[n] = JSON.parse(pack(n))[0].filename;
  }
  console.log(`Đã đóng gói vào ${out}:\n${PACKAGES.map((n) => `  ${files[n]}`).join('\n')}\nApp cài:\n${['contracts', 'platform', 'module-sdk', 'catalog', 'web-shell', 'cli'].map((n) => `  "@bizcity/${n}": "${url(files[n])}",`).join('\n')}`);
} finally {
  for (const [n, s] of Object.entries(originals)) writeFileSync(pkgPath(n), s); // trả lại nguyên tệp dù lỗi
}

// [2026-12-07 10:20 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-33 — bộ phát hành: SBOM (CycloneDX) + release-manifest.json + SHA256SUMS, rồi tự kiểm (kiem-ban-phat-hanh).
//   Trước đây SHA256SUMS làm tay lúc đăng Release, không có manifest / SBOM. Kiểm hỏng ⇒ dừng (không đăng bộ tệp lệch).
{
  const B = await import('./ban-phat-hanh.mjs');
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
  const sbom = JSON.stringify(B.buildSbom(PACKAGES.map((n) => ({ name: n, dir: path.join('packages', n) })), ver), null, 2) + '\n';
  writeFileSync(path.join(out, B.SBOM), sbom);
  const packages = PACKAGES.map((n) => {
    const buf = readFileSync(path.join(out, files[n]));
    const deps = Object.keys(JSON.parse(originals[n]).dependencies ?? {}).filter((d) => d.startsWith('@bizcity/')).sort();
    return { name: `@bizcity/${n}`, file: files[n], bytes: buf.length, sha256: B.sha256(buf), integrity: B.sha512Integrity(buf), bizcityDeps: deps };
  });
  const surface = path.join('docs', 'scoreboard', 'api-surface.json');
  const manifest = {
    schema: B.MANIFEST_SCHEMA, version: ver,
    source: { repo: REPO, commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain', '--untracked-files=no') !== '' },
    install: GOC ? { base: GOC } : { base: `https://github.com/${REPO}/releases/download/v${ver}/` },
    packages,
    apiSurface: existsSync(surface) ? { file: 'docs/scoreboard/api-surface.json', sha256: B.sha256(readFileSync(surface)) } : null,
    migrations: B.coreMigrations(path.join('packages', 'platform', 'db', 'migrations')),
    sbom: { file: B.SBOM, format: 'CycloneDX 1.5', sha256: B.sha256(Buffer.from(sbom)) },
  };
  const mText = JSON.stringify(manifest, null, 2) + '\n';
  writeFileSync(path.join(out, B.MANIFEST), mText);
  writeFileSync(path.join(out, B.SUMS), B.sumsText([...packages.map((p) => ({ file: p.file, sha256: p.sha256 })), { file: B.SBOM, sha256: manifest.sbom.sha256 }, { file: B.MANIFEST, sha256: B.sha256(Buffer.from(mText)) }]));
  const errs = B.checkRelease(out, { expect: PACKAGES });
  if (errs.length) { console.error(`Bộ phát hành KHÔNG ĐẠT kiểm (${errs.length} lỗi):\n${errs.map((e) => `  ✗ ${e}`).join('\n')}`); process.exit(1); }
  console.log(`Bộ phát hành: ${B.SUMS}, ${B.MANIFEST}, ${B.SBOM} (${JSON.parse(sbom).components.length} thành phần) — tự kiểm ĐẠT${manifest.source.dirty ? ' (cây nguồn có thay đổi chưa commit — không dùng để đăng Release)' : ''}`);
}
