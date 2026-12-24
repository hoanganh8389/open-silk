#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-16 11:03 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK lát A (lane I) — 30 Trust Silk gốc SINH từ catalog thuộc tính, không viết tay, không nguồn thứ hai.
//   Nguồn có thẩm quyền: docs/trust/stability-properties.json (bất biến, phạm vi, oracle, revision, verifier, known gaps) + trường `silk` của từng thuộc tính
//   (mã Trust Silk, phiên bản tri thức, tiêu đề, ý định ngắn, từ khoá, concepts / aliases Neuralese). Tệp docs/silk/trust.*.silk.md là bản chiếu tất định
//   theo chuẩn bizcity_silk_thread@1 hồ sơ `kind: trust` (bizcity-platform BIZCITY-SILK-THREAD-v1 §3b, nháp). Muốn đổi nội dung: sửa catalog rồi sinh lại.
//   Không ghi độ trưởng thành / health vào tệp sợi (đọc từ STABILITY-MATURITY.md), nên chạy lại test không đổi tệp sợi.
//   Khối neuralese ghi rõ asset_type: trust-silk ⇒ công cụ Silk bản cũ (chỉ biết business-silk) báo ON-D2 thay vì lặng lẽ coi là business-silk.
//
//   node tools/stability-silk.mjs [--commit <sha>]   sinh / cập nhật docs/silk/trust.*.silk.md (commit ghim mặc định = HEAD; mọi tham chiếu phải có ở commit đó)
//   node tools/stability-silk.mjs --check            tệp trên đĩa khớp bản sinh lại với commit ghim đang ghi trong tệp — thoát 1 nếu lệch / thiếu / thừa
// [2026-12-24 07:45 PM Johnny Chu - Chu Hoàng Anh] SILK-INDEX — sinh xong thì dựng lại docs/silk/index.json bằng công cụ Platform đã ghim (`bizcity tool run silk.index`); --check kiểm cả chỉ mục.
//   Trước đây sinh lại 30 sợi mà không dựng chỉ mục ⇒ INDEX_STALE 30/31 từ 2026-12-20 (open-ba DANH-GIA-TRUONG-THANH-VONG-HOC N3).
//   Công cụ không chạy được (chưa có cache, không mạng) ⇒ --check báo BỎ QUA chỉ mục (không tính là đạt); sinh thì thoát 1 kèm lệnh chạy tay.
//   --no-index: sinh mà không dựng chỉ mục (chỉ dùng khi tự chạy lệnh chỉ mục ngay sau).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG = 'docs/trust/stability-properties.json';
const DIR = 'docs/silk';
const REPO = 'hoanganh8389/open-silk';
const ID_RE = /^trust\.[a-z][a-z0-9-]*$/;
const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
/** Chữ chép từ catalog vào ô bảng / gạch đầu dòng: bỏ backtick (không biến thành tham chiếu), không phá bảng. */
const prose = (s) => String(s ?? '').replace(/`/g, "'").replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const yamlList = (xs) => `[${xs.join(', ')}]`;
const CLI = 'packages/cli/bin/bizcity.mjs';
const INDEX_CMD = `node ${CLI} tool run silk.index`;

// [2026-12-24 07:45 PM Johnny Chu - Chu Hoàng Anh] SILK-INDEX — đọc kết quả `tool run silk.index [--check]`: dòng đầu in trạng thái của công cụ ghim (OK / INDEX_STALE); thoát khác 0 hoặc không có dòng đó ⇒ không chạy được
/** @returns {'OK'|'STALE'|'UNAVAILABLE'} */
export function indexVerdict(status, out) {
  const head = String(out ?? '').split(/\r?\n/).find((l) => /── silk\.index @/.test(l));
  if (status !== 0 || !head) return 'UNAVAILABLE';
  if (/INDEX_STALE/.test(head)) return 'STALE';
  return /— OK;/.test(head) ? 'OK' : 'UNAVAILABLE';
}
function runIndex(...extra) {
  const r = spawnSync(process.execPath, [path.join(ROOT, CLI), 'tool', 'run', 'silk.index', ...extra], { cwd: ROOT, encoding: 'utf8' });
  return indexVerdict(r.status, `${r.stdout ?? ''}${r.stderr ?? ''}`);
}

/** Kiểm ánh xạ: mỗi thuộc tính một mã trust.* duy nhất, đủ trường. Trả danh sách lỗi. */
export function checkMapping(cat) {
  const bad = []; const seen = new Map();
  for (const p of cat.properties) {
    const s = p.silk;
    if (!s) { bad.push(`${p.id}: thiếu trường silk`); continue; }
    if (!ID_RE.test(s.id ?? '')) bad.push(`${p.id}: silk.id "${s.id}" phải dạng trust.<tên>`);
    if (seen.has(s.id)) bad.push(`${p.id}: silk.id ${s.id} trùng với ${seen.get(s.id)}`); seen.set(s.id, p.id);
    if (!/^\d+\.\d+\.\d+$/.test(s.version ?? '')) bad.push(`${p.id}: silk.version phải là semver`);
    for (const k of ['title', 'intent']) if (!s[k]) bad.push(`${p.id}: thiếu silk.${k}`);
    for (const k of ['keywords', 'concepts']) if (!s[k]?.length) bad.push(`${p.id}: thiếu silk.${k}`);
  }
  return bad;
}

// [2026-12-16 11:27 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK lát B1 — nối Sổ lỗi đã gặp: dòng LOI-DA-GAP nào nêu tệp verifier của thuộc tính thì sợi dẫn tới dòng đó
//   (mã, loại, trạng thái). Không lập sổ mới: đọc docs/LOI-DA-GAP.md ở commit ghim, khớp theo tên tệp test.
// [2026-12-21 09:31 PM Johnny Chu - Chu Hoàng Anh] FL-SILK — bài học của app (test nằm ở repo khác) nối bằng mã sợi ghi ngay trong dòng sổ: `trust.<tên>`. Một nguồn (dòng sổ), đọc được hai chiều.
/** Các Trust Silk mà một dòng sổ lỗi nêu tên trong dấu `…`. */
export const silkRefs = (text) => [...new Set([...String(text ?? '').matchAll(/`(trust\.[a-z][a-z0-9-]*)`/g)].map((m) => m[1]))];
/** Dòng sổ lỗi: [{ id, loai, status, text }] từ bảng Markdown của docs/LOI-DA-GAP.md. */
export function failureRows(md) {
  return String(md ?? '').split('\n').filter((l) => /^\| L-\d+ /.test(l)).map((l) => {
    const c = l.split('|').slice(1, -1).map((x) => x.trim());
    return { id: /L-\d+/.exec(c[0])[0], loai: c[1], status: c[c.length - 1], text: l };
  });
}

/** Một tệp sợi, tất định từ (thuộc tính, commit ghim, ngày của commit ghim, sổ lỗi ở commit ghim). */
export function renderSilk(p, cat, { commit, updated, failures = [] }) {
  const s = p.silk;
  const files = [...new Set((p.verifiers ?? []).map((v) => v.file))];
  const related = [...new Set((p.related ?? []).map((r) => r.file))];
  const blocked = !files.length && p.blocked;
  const pillar = cat.pillars.find((g) => g.id === p.pillar);
  const met = failures.filter((f) => files.some((x) => f.text.includes(path.basename(x))) || silkRefs(f.text).includes(s.id)).sort((a, b) => Number(a.id.slice(2)) - Number(b.id.slice(2)));
  const gaps = [...(p.known_gaps ?? []).map(prose), ...(blocked ? [`BLOCKED: ${prose(p.blocked.reason)} — cần: ${p.blocked.needs.map(prose).join('; ')} (từ ${p.blocked.since})`] : []),
    ...met.map((f) => `Lỗi đã gặp \`docs/LOI-DA-GAP.md#${f.id}\` (${prose(f.loai)}, ${prose(f.status)})`)];
  const fm = [
    '---', 'silk: bizcity_silk_thread@1', 'kind: trust', `property_refs: ${yamlList([p.id])}`, `id: ${s.id}`, `title: ${s.title}`, `intent: ${s.intent}`,
    `keywords: ${yamlList([p.id, ...s.keywords])}`, `version: ${s.version}`, 'language: vi', `repo: ${REPO}`, `commit: ${commit}`, `updated: ${updated}`,
    'origin: retrospective', 'spec: proposed', `implementation: ${blocked ? 'spec-only' : 'partial'}`, `verification: ${blocked ? 'none' : 'reported'}`,
    'acceptance: not-recorded', 'sharing: repo', 'contributors: [Johnny Chu - Chu Hoàng Anh]',
    'neuralese:', '  schema: open_neuralese@1', '  asset_type: trust-silk', `  concepts: ${yamlList(s.concepts)}`, ...(s.aliases?.length ? [`  aliases: ${yamlList(s.aliases)}`] : []), '---', '',
  ];
  const ruleSrc = [`\`${CATALOG}#${p.id}\``, ...files.map((f) => `\`${f}\``)].join(' · ');
  const body = [
    `<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ ${CATALOG} (${p.id}, revision ${p.revision}) — không sửa tay; sửa catalog rồi chạy lại -->`, '',
    `# Silk — ${s.title}`, '',
    '## Ý định', '',
    `${prose(s.intent)}. Trust Silk gốc cho thuộc tính ${p.id} (nhóm ${p.pillar} ${pillar?.name ?? ''}, Trust ${p.trust.join(', ')}). Chủ sở hữu kỹ thuật: ${prose(p.owner)}. Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.`, '',
    '## Quy tắc hiện hành', '',
    '| ID | Quy tắc | Loại | Nguồn |', '|---|---|---|---|',
    `| R01 | ${prose(p.invariant)} (${p.id}, revision ${p.revision}) | invariant | ${ruleSrc} |`, '',
    '## Phạm vi áp dụng', '',
    `- Phạm vi đã kiểm: ${p.scope ? prose(p.scope) : 'chưa khai (chưa có verifier)'}`,
    `- Oracle độc lập: ${p.oracle ? prose(p.oracle) : 'chưa khai'}`,
    `- Bắt buộc ở cổng phát hành: ${p.mandatory ? 'có' : 'chưa (chờ chủ duyệt)'} · phạm vi / oracle đã duyệt: ${p.review ? `có (${prose(p.review.by)}, ${p.review.date})` : 'chưa'}`, '',
    '## Cảnh báo', '',
    ...(gaps.length ? gaps.map((g) => `- ${g}`) : ['- Không có giới hạn đã khai trong catalog.']),
    '- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.', '',
    '## Tests', '',
    ...(files.length ? files.map((f) => `- Verifier: \`${f}\` (ca có tiền tố "STAB ${p.id}")`) : ['- Chưa có verifier.']),
    ...related.map((f) => `- Test nền liên quan: \`${f}\``), '',
    '## Dùng lại', '',
    `Repo khác: dẫn \`${REPO}:${s.id}\` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.`, '',
    '## Nguồn', '',
    `\`${CATALOG}\` · \`docs/trust/STABILITY.md\``, '',
  ];
  return [...fm, ...body].join('\n');
}

function pinOf(text) { return /^commit: ([0-9a-f]{40})$/m.exec(text)?.[1] ?? null; }
const updatedOf = (sha) => git('show', '-s', '--format=%cs', sha);
const failuresAt = (sha) => { try { return failureRows(git('show', `${sha}:docs/LOI-DA-GAP.md`)); } catch { return []; } };

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const cat = JSON.parse(readFileSync(path.join(ROOT, CATALOG), 'utf8'));
  const bad = checkMapping(cat);
  if (bad.length) { for (const b of bad) console.log(`✗ ${b}`); console.log('KẾT LUẬN: KHÔNG ĐẠT (ánh xạ sai)'); process.exit(1); }
  const want = new Set(cat.properties.map((p) => `${p.silk.id}.silk.md`));
  const onDisk = existsSync(path.join(ROOT, DIR)) ? readdirSync(path.join(ROOT, DIR)).filter((f) => /^trust\..*\.silk\.md$/.test(f)) : [];
  if (process.argv.includes('--check')) {
    const problems = [];
    for (const p of cat.properties) {
      const file = path.join(ROOT, DIR, `${p.silk.id}.silk.md`);
      if (!existsSync(file)) { problems.push(`${p.id}: thiếu ${DIR}/${p.silk.id}.silk.md`); continue; }
      const have = readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); const pin = pinOf(have);
      if (!pin) { problems.push(`${p.id}: tệp không có commit ghim`); continue; }
      if (have !== renderSilk(p, cat, { commit: pin, updated: updatedOf(pin), failures: failuresAt(pin) })) problems.push(`${p.id}: tệp khác bản sinh lại (sửa tay, hoặc catalog đổi) — chạy: node tools/stability-silk.mjs`);
    }
    for (const f of onDisk) if (!want.has(f)) problems.push(`${f}: thừa (không thuộc thuộc tính nào trong catalog)`);
    // [2026-12-24 07:45 PM Johnny Chu - Chu Hoàng Anh] SILK-INDEX — chỉ mục phải khớp các sợi trên đĩa
    const idx = runIndex('--check');
    if (idx === 'STALE') problems.push(`docs/silk/index.json cũ so với các sợi — chạy: ${INDEX_CMD}`);
    for (const x of problems) console.log(`✗ ${x}`);
    if (idx === 'UNAVAILABLE') console.log(`○ chỉ mục: BỎ QUA — không chạy được công cụ ghim (${INDEX_CMD} --check); không tính là đạt`);
    console.log(`stability-silk: ${cat.properties.length} sợi trust — ${problems.length ? 'KHÔNG ĐẠT' : 'ĐẠT'}${idx === 'UNAVAILABLE' ? ' (chỉ mục chưa kiểm)' : ''}`); process.exit(problems.length ? 1 : 0);
  }
  const i = process.argv.indexOf('--commit'); const commit = i > -1 ? git('rev-parse', process.argv[i + 1]) : git('rev-parse', 'HEAD');
  const updated = updatedOf(commit); const failures = failuresAt(commit);
  for (const p of cat.properties) writeFileSync(path.join(ROOT, DIR, `${p.silk.id}.silk.md`), renderSilk(p, cat, { commit, updated, failures }));
  for (const f of onDisk) if (!want.has(f)) unlinkSync(path.join(ROOT, DIR, f));
  console.log(`stability-silk: đã sinh ${cat.properties.length} sợi trust, ghim ${commit.slice(0, 10)} (${updated})`);
  // [2026-12-24 07:45 PM Johnny Chu - Chu Hoàng Anh] SILK-INDEX — dựng lại chỉ mục ngay sau khi sinh, rồi kiểm lại
  if (!process.argv.includes('--no-index')) {
    const built = runIndex(); const after = built === 'OK' ? runIndex('--check') : built;
    if (after !== 'OK') { console.log(`✗ chưa dựng được docs/silk/index.json (${after}) — chạy: ${INDEX_CMD}`); process.exit(1); }
    console.log('stability-silk: đã dựng lại docs/silk/index.json');
  }
}
