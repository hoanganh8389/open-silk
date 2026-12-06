#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 10:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-33 (docs/uar/40 §6: bộ phát hành có SHA256SUMS + release-manifest.json + SBOM) — thư viện dùng chung của
//   dong-goi.mjs (ghi) và kiem-ban-phat-hanh.mjs (kiểm). Không phụ thuộc gói ngoài (R-PLAT-5): đọc .tgz bằng zlib + bộ đọc tar tối thiểu.
//   Tệp sinh ra (cạnh các .tgz):
//     SHA256SUMS              `<sha256> *<tệp>` — cùng khuôn sha256sum (bản phát hành cũ làm tay); gồm .tgz, SBOM và chính manifest
//     release-manifest.json   bizcity_release_manifest@1: phiên bản, commit nguồn, từng gói (tệp, sha256, integrity npm, phụ thuộc @bizcity),
//                             vân bề mặt API (docs/scoreboard/api-surface.json), sổ migration lõi (tên + checksum như db/migrate.ts)
//     sbom.cdx.json           CycloneDX 1.5: gói @bizcity + MỌI phụ thuộc chạy thật (đệ quy, phiên bản đã cài, giấy phép, purl) và đồ thị phụ thuộc
//   Không ghi giờ — cùng nguồn + cùng cây phụ thuộc ⇒ cùng tệp (dựng lại được).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

export const MANIFEST = 'release-manifest.json';
export const SUMS = 'SHA256SUMS';
export const SBOM = 'sbom.cdx.json';
export const MANIFEST_SCHEMA = 'bizcity_release_manifest@1';

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
export const sha512Integrity = (buf) => `sha512-${createHash('sha512').update(buf).digest('base64')}`;

// [2026-12-08 09:00 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 — bộ đọc tar tách ra để kiem-repo-khach băm MỌI tệp trong gói lõi.
/** Mọi tệp thường trong .tgz (gói npm: dưới `package/`): [{ name, body: Buffer }]. */
export function tgzEntries(tgz) {
  const tar = gunzipSync(readFileSync(tgz));
  const out = [];
  let longName = null;
  for (let off = 0; off + 512 <= tar.length;) {
    const h = tar.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const str = (a, b) => h.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(str(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(h[156] || 48);
    const prefix = str(345, 500);
    const name = longName ?? (prefix ? `${prefix}/${str(0, 100)}` : str(0, 100));
    longName = null;
    const body = tar.subarray(off + 512, off + 512 + size);
    if (type === 'L') longName = body.toString('utf8').replace(/\0.*$/s, '');
    else if (type === '0' || type === '\0') out.push({ name, body: Buffer.from(body) });
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

/** Đọc một tệp trong .tgz. Trả Buffer hoặc null. */
export function readFromTgz(tgz, inner) {
  return tgzEntries(tgz).find((e) => e.name === inner)?.body ?? null;
}

/** Thư mục cài của `dep` nhìn từ `fromDir` (luật tìm node_modules của Node, đi ngược lên). */
function findDep(fromDir, dep) {
  for (let d = fromDir; ; d = path.dirname(d)) {
    const p = path.join(d, 'node_modules', dep, 'package.json');
    if (existsSync(p)) return path.dirname(realpathSync(p));
    if (path.dirname(d) === d) return null;
  }
}
const purl = (name, version) => `pkg:npm/${name.startsWith('@') ? `%40${name.slice(1)}` : name}@${version}`;
const licenseOf = (pj) => (typeof pj.license === 'string' ? pj.license : pj.license?.type ?? (Array.isArray(pj.licenses) ? pj.licenses.map((l) => l.type ?? l).join(' OR ') : null));

/**
 * SBOM CycloneDX 1.5 cho các gói phát hành. `pkgs`: [{ name: 'platform', dir: 'packages/platform' }].
 * Phụ thuộc chạy thật = dependencies + optionalDependencies (đã cài), đệ quy; peer không tính (app tự cài). Phụ thuộc @bizcity/* trỏ sang gói cùng bản.
 */
export function buildSbom(pkgs, version) {
  const comps = new Map(); // ref → component
  const deps = new Map(); // ref → Set(ref)
  const missing = [];
  const visit = (dir, fromRef) => {
    const pj = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
    for (const dep of Object.keys({ ...(pj.dependencies ?? {}), ...(pj.optionalDependencies ?? {}) })) {
      if (dep.startsWith('@bizcity/')) { deps.get(fromRef).add(purl(dep, version)); continue; }
      const d = findDep(dir, dep);
      if (!d) { if (!(pj.optionalDependencies ?? {})[dep]) missing.push(`${pj.name} → ${dep}`); continue; }
      const dpj = JSON.parse(readFileSync(path.join(d, 'package.json'), 'utf8'));
      const ref = purl(dpj.name, dpj.version);
      deps.get(fromRef).add(ref);
      if (comps.has(ref)) continue;
      const lic = licenseOf(dpj);
      comps.set(ref, { type: 'library', 'bom-ref': ref, name: dpj.name, version: dpj.version, purl: ref, ...(lic ? { licenses: [{ expression: lic }] } : {}) });
      deps.set(ref, new Set());
      visit(d, ref);
    }
  };
  for (const p of pkgs) {
    const pj = JSON.parse(readFileSync(path.join(p.dir, 'package.json'), 'utf8'));
    const ref = purl(pj.name, version);
    const lic = licenseOf(pj);
    comps.set(ref, { type: 'library', 'bom-ref': ref, name: pj.name, version, purl: ref, ...(lic ? { licenses: [{ expression: lic }] } : {}) });
    deps.set(ref, new Set());
    visit(p.dir, ref);
  }
  if (missing.length) throw new Error(`SBOM: phụ thuộc chưa cài (chạy pnpm install): ${missing.join(', ')}`);
  const sorted = [...comps.values()].sort((a, b) => a['bom-ref'].localeCompare(b['bom-ref']));
  return {
    bomFormat: 'CycloneDX', specVersion: '1.5', version: 1,
    metadata: { component: { type: 'application', 'bom-ref': purl('@bizcity/open-silk', version), name: 'open-silk', version } },
    components: sorted,
    dependencies: [...deps.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([ref, s]) => ({ ref, dependsOn: [...s].sort() })),
  };
}

/** Sổ migration lõi: tên + checksum (CRLF→LF, như migrationChecksum của db/migrate.ts). */
export function coreMigrations(dir) {
  return readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort()
    .map((file) => ({ source: 'core', file, sha256: sha256(readFileSync(path.join(dir, file), 'utf8').replace(/\r\n/g, '\n')) }));
}

export const sumsText = (entries) => entries.map((e) => `${e.sha256} *${e.file}`).join('\n') + '\n';
export function parseSums(text) {
  const out = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line.trim());
    if (!m) throw new Error(`SHA256SUMS: dòng sai khuôn: ${line}`);
    out.set(m[2], m[1]);
  }
  return out;
}

/**
 * Kiểm một thư mục phát hành (sau dong-goi). Trả danh sách lỗi (rỗng = đạt). `opts.expect`: danh sách tên gói bắt buộc (vd PACKAGES của dong-goi).
 * Kiểm: manifest đúng schema + phiên bản; mỗi tệp có trên đĩa, sha256 + integrity khớp, có trong SHA256SUMS (và SHA256SUMS không thừa / thiếu);
 * package.json trong tgz: đúng tên + phiên bản, không `workspace:`, không điều kiện `development`, phụ thuộc @bizcity/* trỏ tệp của CÙNG bản;
 * SBOM: có mọi gói @bizcity cùng phiên bản và mọi phụ thuộc chạy thật mà package.json trong tgz khai.
 */
export function checkRelease(dir, opts = {}) {
  const errs = [];
  const mPath = path.join(dir, MANIFEST);
  if (!existsSync(mPath)) return [`thiếu ${MANIFEST}`];
  let m;
  try { m = JSON.parse(readFileSync(mPath, 'utf8')); } catch (e) { return [`${MANIFEST} không đọc được: ${e.message}`]; }
  if (m.schema !== MANIFEST_SCHEMA) errs.push(`${MANIFEST}: schema ${m.schema} ≠ ${MANIFEST_SCHEMA}`);
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(m.version ?? '')) errs.push(`${MANIFEST}: phiên bản sai khuôn: ${m.version}`);
  if (!/^[0-9a-f]{40}$/.test(m.source?.commit ?? '')) errs.push(`${MANIFEST}: thiếu commit nguồn`);
  const pk = Array.isArray(m.packages) ? m.packages : [];
  for (const need of opts.expect ?? []) if (!pk.some((p) => p.name === `@bizcity/${need}`)) errs.push(`${MANIFEST}: thiếu gói @bizcity/${need}`);
  let sums = new Map();
  if (!existsSync(path.join(dir, SUMS))) errs.push(`thiếu ${SUMS}`);
  else { try { sums = parseSums(readFileSync(path.join(dir, SUMS), 'utf8')); } catch (e) { errs.push(e.message); } }
  const files = new Set(pk.map((p) => p.file));
  if (sums.size && sums.get(MANIFEST) !== sha256(readFileSync(mPath))) errs.push(`${SUMS}: sha256 của ${MANIFEST} không khớp tệp`);
  for (const f of sums.keys()) if (!files.has(f) && f !== SBOM && f !== MANIFEST) errs.push(`${SUMS}: ${f} không có trong ${MANIFEST}`);
  let sbom = null;
  if (!existsSync(path.join(dir, SBOM))) errs.push(`thiếu ${SBOM}`);
  else {
    const buf = readFileSync(path.join(dir, SBOM));
    try { sbom = JSON.parse(buf.toString('utf8')); } catch (e) { errs.push(`${SBOM} không đọc được: ${e.message}`); }
    if (sums.get(SBOM) !== sha256(buf)) errs.push(`${SUMS}: sha256 của ${SBOM} không khớp tệp`);
    if (m.sbom?.sha256 !== sha256(buf)) errs.push(`${MANIFEST}: sha256 của ${SBOM} không khớp tệp`);
  }
  const sbomRefs = new Set((sbom?.components ?? []).map((c) => `${c.name}@${c.version}`));
  const sbomNames = new Set((sbom?.components ?? []).map((c) => c.name));
  for (const p of pk) {
    const f = path.join(dir, p.file);
    if (!existsSync(f)) { errs.push(`${p.file}: thiếu tệp`); continue; }
    const buf = readFileSync(f);
    const h = sha256(buf);
    if (h !== p.sha256) errs.push(`${p.file}: sha256 ${h.slice(0, 12)} ≠ manifest ${String(p.sha256).slice(0, 12)} (tệp đổi sau khi đóng gói)`);
    if (sums.get(p.file) !== h) errs.push(`${p.file}: không khớp ${SUMS}`);
    if (p.integrity !== sha512Integrity(buf)) errs.push(`${p.file}: integrity không khớp`);
    let raw;
    try { raw = readFromTgz(f, 'package/package.json'); } catch (e) { errs.push(`${p.file}: không giải nén được (${e.code ?? e.message})`); continue; }
    if (!raw) { errs.push(`${p.file}: không có package/package.json`); continue; }
    const pj = JSON.parse(raw.toString('utf8'));
    if (pj.name !== p.name || pj.version !== m.version) errs.push(`${p.file}: package.json là ${pj.name}@${pj.version}, manifest ${p.name}@${m.version}`);
    if (JSON.stringify(pj.exports ?? {}).includes('"development"')) errs.push(`${p.file}: exports còn điều kiện development (trỏ src .ts)`);
    for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const [dep, spec] of Object.entries(pj[field] ?? {})) {
        if (String(spec).startsWith('workspace:')) errs.push(`${p.file}: ${dep} còn "${spec}"`);
        if (dep.startsWith('@bizcity/')) {
          const target = pk.find((x) => x.name === dep);
          if (!target) errs.push(`${p.file}: phụ thuộc ${dep} không có trong bản phát hành`);
          else if (!String(spec).endsWith(`/${target.file}`) && String(spec) !== target.file) errs.push(`${p.file}: ${dep} trỏ "${spec}" — không phải tệp ${target.file} của cùng bản`);
        } else if (field !== 'peerDependencies' && sbom && !sbomNames.has(dep)) errs.push(`${SBOM}: thiếu phụ thuộc ${dep} của ${p.name}`);
      }
    }
    if (sbom && !sbomRefs.has(`${p.name}@${m.version}`)) errs.push(`${SBOM}: thiếu ${p.name}@${m.version}`);
  }
  return errs;
}
