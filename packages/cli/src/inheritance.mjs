// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-16 09:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01a (ADR-0019 D2, D3, Q009-11) — hồ sơ kế thừa của một bản phát hành:
//   trường TUỲ CHỌN `inheritance` trong release-manifest.json (bizcity_release_manifest@1 không đổi nghĩa; bộ đọc cũ bỏ qua trường lạ — đã kiểm ở ADR-0019 D2).
//   Ghim Platform tooling / AgentLess bằng commit đầy đủ, mẫu khối chỉ dẫn bằng sha256, và liệt kê năng lực theo sáu chiều. Năng lực chỉ trỏ tới MÃ THAO TÁC
//   trong danh sách cho phép dưới đây (CLI tin cậy tự giữ) — hồ sơ không bao giờ mang chuỗi lệnh shell. Tệp này không phụ thuộc gì (release-check.mjs và upgrade.mjs cùng dùng).
//   Băm sha256 chỉ là toàn vẹn; nguồn gốc là liên kết thẻ ↔ commit (Q009-9) cho tới khi có chữ ký.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const INHERITANCE_SCHEMA = 'bizcity_inheritance_profile@0';
// [2026-12-16 11:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-04a — tệp nguồn hồ sơ đi kèm gói CLI: CLI đang chạy mang chính ghim của bản phát hành của nó (ADR-0019 D9)
export const CLI_PROFILE = fileURLToPath(new URL('../inheritance.json', import.meta.url));
/** Đọc tệp nguồn hồ sơ (đã duyệt qua PR), bỏ chú thích, gắn schema. dong-goi nhúng vào manifest; checkRelease kiểm hình dạng. */
export function loadInheritanceSource(file = CLI_PROFILE) {
  const { $comment, ...body } = JSON.parse(readFileSync(file, 'utf8')); // eslint-disable-line no-unused-vars
  return { schema: INHERITANCE_SCHEMA, ...body };
}
/** ADR-0019 — sáu chiều kế thừa. */
export const DIMENSIONS = Object.freeze(['software_runtime', 'agent_runtime', 'neuralese', 'knowledge', 'trust', 'compatibility']);
/** Repo được phép làm nguồn của từng ghim. Thêm repo = sửa CLI qua PR, không phải sửa hồ sơ. */
export const TRUSTED_REPOS = Object.freeze({ platform_tooling: 'hoanganh8389/bizcity-platform', agentless: 'hoanganh8389/agentless-skill' });
export const APPLICABILITY = Object.freeze(['app', 'dev', 'release']);

/**
 * Danh sách thao tác cho phép (ADR-0019 D3, D9; §4.1 "allowlisted operation registry"): mã → công cụ ở repo nào, đối số cố định.
 * Chỗ giữ: `<app>` thư mục app · `<query>` câu tra (một đối số, không qua shell) · `<id>` mã sợi · `<file>` tệp trong app · `<core>` bản lõi app đang ghim.
 * `options` = cờ có giá trị được phép · `switches` = cờ không giá trị được phép · `exits` = nghĩa mã thoát riêng của công cụ · `writes` = có ghi vào app.
 * `document` = đầu ra là một tài liệu JSON: chế độ chữ in đúng đầu ra khi OK (không dòng tiêu đề) để `> tệp` cho JSON hợp lệ.
 * `multiOptions` = cờ có giá trị được LẶP (mỗi lần một giá trị, giữ thứ tự).
 * `stamp` = CLI tự thêm `--platform-commit <commit đã ghim>` và `--profile <băm hồ sơ kế thừa>` (người dùng không tự khai hai giá trị này).
 * `lines` = chữ đầu dòng đầu của đầu ra → trạng thái · `assess` = cách CLI xét thêm đầu ra JSON ('projection': quyết định mở, bất biến thiếu, nguồn cũ ⇒ INCOMPLETE).
 * [2026-12-16 11:43 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05a — gate luôn chạy --json (bản chữ luôn thoát 0 ⇒ trước đây MISSING hiện thành OK); thêm show / impact / readme; find chỉ thấy ở Library ⇒ LIBRARY_ONLY.
 * [2026-12-16 11:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-04a — gọi thật qua `bizcity tool` ở commit đã ghim (toolchain.mjs); thêm --repo cho silk, neuralese.project, library.search.
 */
const SILK = 'tools/silk.mjs';
// [2026-12-16 01:36 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b — fileOptions: cờ mang đường dẫn tệp; giá trị phải nằm trong app (như <file>)
const op = (repo, tool, args, extra = {}) => Object.freeze({ repo, tool, args, options: [], multiOptions: [], switches: [], fileOptions: [], exits: {}, lines: {}, assess: null, writes: false, stamp: false, document: false, ...extra });
export const OPERATIONS = Object.freeze({
  'release.check': op('open-silk', 'bizcity upgrade plan --release', []),
  'agents-block.preview': op('platform_tooling', 'tools/agents-block.mjs', ['--repo', '<app>'], { exits: { 1: 'DRIFT' } }),
  'agents-block.write': op('platform_tooling', 'tools/agents-block.mjs', ['--repo', '<app>', '--write'], { writes: true }),
  'silk.check': op('platform_tooling', SILK, ['check', '--repo', '<app>'], { exits: { 1: 'INVALID' } }),
  'silk.index': op('platform_tooling', SILK, ['index', '--repo', '<app>'], { switches: ['--check'], writes: true, exits: { 1: 'INDEX_STALE' } }),
  'silk.find': op('platform_tooling', SILK, ['find', '<query>', '--repo', '<app>'], { lines: { 'Repo này chưa có': 'LIBRARY_ONLY' } }),
  'silk.show': op('platform_tooling', SILK, ['show', '<id>', '--repo', '<app>'], { options: ['--level'] }),
  'silk.dupes': op('platform_tooling', SILK, ['dupes', '<query>', '--repo', '<app>'], { exits: { 3: 'DUPLICATES' } }),
  'silk.project': op('platform_tooling', SILK, ['project', '<id>', '--repo', '<app>'], { options: ['--level', '--budget'], switches: ['--stale'], exits: { 1: 'NOT_FOUND', 3: 'BUDGET_TOO_SMALL' }, assess: 'projection' }),
  'silk.impact': op('platform_tooling', SILK, ['impact', '--repo', '<app>'], { options: ['--base', '--head'], lines: { NO_OP: 'NO_OP', IMPACTED: 'IMPACTED' } }),
  'silk.readme': op('platform_tooling', SILK, ['readme', '--repo', '<app>'], { switches: ['--write', '--print'], writes: true, exits: { 1: 'DRIFT' } }),
  'silk.reconcile': op('platform_tooling', SILK, ['reconcile', '--repo', '<app>'], { options: ['--ref'], switches: ['--json'], exits: { 3: 'REVIEW' } }),
  'silk.stale': op('platform_tooling', SILK, ['stale', '--repo', '<app>'], { options: ['--ref'] }),
  // [2026-12-18 04:07 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-4b — Silk Completion Gate (bizcity-platform #294–#297): gate đọc cả mô tả PR (--pr-body <tệp trong app>); chạy bóng trên PR đã merge (silk.shadow, chỉ báo cáo);
  //   --business-path chỉ để đo thử đường nghiệp vụ. Không có --strict ở đây: bật chặn là quyết định của chủ dự án (Q-SCG-2).
  'silk.gate': op('platform_tooling', SILK, ['gate', '--repo', '<app>', '--json'], { options: ['--base', '--head'], fileOptions: ['--pr-body'] }),
  'silk.shadow': op('platform_tooling', SILK, ['gate', '--repo', '<app>', '--shadow', '<file>'], { multiOptions: ['--business-path'], timeoutMs: 1_800_000 }), // [2026-12-19 03:56 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-8 — chạy bóng trên ~120 PR mất ~7 phút
  'silk.kpi': op('platform_tooling', SILK, ['kpi', '--repo', '<app>', '--json'], { options: ['--since', '--ref'] }), // [2026-12-19 03:56 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-8 — Native Capture, Cross-repo Reuse
  'neuralese.project': op('platform_tooling', 'tools/neuralese.mjs', ['project', '<file>', '--repo', '<app>'], { options: ['--level', '--budget'], exits: { 1: 'INVALID', 3: 'BUDGET_TOO_SMALL' }, assess: 'projection' }),
  'library.search': op('platform_tooling', 'tools/library-agent.mjs', ['search', '<query>', '--release', '<core>', '--json'], { options: ['--limit', '--kind'], exits: { 3: 'INDEX_STALE' } }),
  'lint.check': op('platform_tooling', 'tools/lint.mjs', ['check', '--repo', '<app>'], { options: ['--changed'] }),
  'code-quality.check': op('platform_tooling', 'tools/code-quality-check.mjs', ['check', '--repo', '<app>'], { options: ['--changed'] }),
  // [2026-12-16 01:24 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b — cổng Native Contributor Intake (bizcity-platform #280): chấm cohort đóng băng trên sổ bằng chứng; chỉ đọc; PASS khi và chỉ khi thoát 0
  // [2026-12-16 01:36 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b — ghi bằng chứng Native Intake (bizcity-platform #281): start tra trước mã và ghi docs/silk/intake/<task>.json (contributor commit tệp đó trước commit mã đầu tiên);
  //   report dựng native-intake-report.json từ Git, gate, check, reconcile, quy tắc đổi — in ra stdout (không có --out: không ghi tệp ngoài app). Không commit, không mạng, không ghi sổ.
  'intake.start': op('platform_tooling', SILK, ['intake', 'start', '--repo', '<app>'], { options: ['--task', '--ref', '--target', '--query', '--decision', '--ids', '--assets'], writes: true }), // [2026-12-18 04:07 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-4b — --assets: nhiều tài sản Business / Trust (One Silk B)
  // [2026-12-18 04:07 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-4b — biên nhận nhiều tài sản (One Silk B, bizcity-platform #293): in ra stdout, thoát 1 khi có vấn đề theo tài sản (VERSION_NOT_BUMPED, CREATE_EXISTED…)
  'intake.assets': op('platform_tooling', SILK, ['intake', 'assets', '--repo', '<app>'], { options: ['--task', '--base', '--head', '--changed-reason', '--body'], exits: { 1: 'INVALID' } }),
  'intake.report': op('platform_tooling', SILK, ['intake', 'report', '--repo', '<app>'], {
    options: ['--task', '--base', '--head', '--pr', '--contributor', '--attribution', '--mode', '--runs', '--compare', '--required-skipped', '--review', '--manual', '--body', '--rules-used', '--changed-reason', '--agent'],
    fileOptions: ['--review'],
    // [2026-12-16 02:15 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b — bizcity-platform #283: báo cáo ghi đúng commit Platform đã ghim (bản cache không phải repo git ⇒ trước đây 'unknown') và băm hồ sơ kế thừa của lõi
    stamp: true,
    document: true,
  }),
  // [2026-12-16 02:39 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-AT-20 — tạo sợi bằng lệnh (bizcity-platform #284): ghi docs/silk/<id>.silk.md, có --task thì thêm biên nhận
  //   docs/silk/intake/<task>.scaffold.<id>.json; nguồn của mỗi quy tắc phải có ở HEAD; không mạng, không commit. Sợi commit lần đầu khác biên nhận ⇒ report tính là viết tay.
  'silk.new': op('platform_tooling', SILK, ['new', '--repo', '<app>'], {
    // [2026-12-16 03:12 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-AT-20 — bizcity-platform #288 / #286: --repo-name (repo không có remote; khác remote ⇒ từ chối), --origin native | retrospective (Never Waste Discovery)
    options: ['--id', '--title', '--intent', '--keywords', '--related', '--distinct-from', '--task', '--language', '--repo-name', '--origin'], multiOptions: ['--rule', '--contributor', '--from'], writes: true, // [2026-12-18 04:07 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-4b — ghi công + nguồn gốc sợi hồi cứu (#296)
  }),
  // [2026-12-19 07:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-9 — EVOLVE bằng lệnh (bizcity-platform #299): thêm Rnn sau dòng cuối, nâng minor, ghi commit / updated / contributors / History / Credits;
  //   nguồn mỗi quy tắc phải có ở HEAD, kiểm hỏng thì trả tệp cũ; có --task thì thêm biên nhận docs/silk/intake/<task>.evolve.<id>.json. Không mạng, không commit.
  'silk.evolve': op('platform_tooling', SILK, ['evolve', '--repo', '<app>'], { options: ['--id', '--kind', '--origin', '--task'], multiOptions: ['--rule', '--contributor', '--from'], writes: true }),
  // [2026-12-20 12:57 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-10 — mức trưởng thành M1–M5 tính từ bằng chứng (bizcity-platform #302): chỉ đọc. --with owner/repo=<dir> và --evidence [owner/repo=]<sổ> lặp được;
  //   silk.maturity in JSON (làm biên nhận cho phase scoreboard), silk.maturity.report in Markdown mở được tới từng lượt; silk.bind nối quy tắc với ca test / phép kiểm CÓ THẬT ở HEAD.
  'silk.maturity': op('platform_tooling', SILK, ['maturity', '--repo', '<app>', '--json'], { options: ['--silk', '--library'], multiOptions: ['--with', '--evidence'], timeoutMs: 900_000 }),
  'silk.maturity.report': op('platform_tooling', SILK, ['maturity', '--repo', '<app>', '--md'], { options: ['--silk', '--library'], multiOptions: ['--with', '--evidence'], timeoutMs: 900_000, document: true }),
  'silk.bind': op('platform_tooling', SILK, ['bind', '--repo', '<app>'], { options: ['--id', '--rule', '--role', '--case'], writes: true }),
  'intake.gate': op('platform_tooling', SILK, ['intake-gate', '--cohort', '<file>', '--evidence', '<file>'], { exits: { 1: 'FAIL' } }),
});

const HEX40 = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const CAP_ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;
const STANDARD = /^[a-z][a-z0-9_]*@\d+$/;
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** So sánh semver (bản -beta đứng trước bản chính). null khi một bên sai khuôn. */
const sign = (d) => (d < 0 ? -1 : d > 0 ? 1 : 0);
/** [major, minor, patch, hạng bản (0 = tiền phát hành, 1 = chính), nhãn] */
const versionKey = (v) => { const m = SEMVER.exec(v ?? ''); return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ? 0 : 1, m[4] ?? ''] : null; };
export function compareVersions(a, b) {
  const x = versionKey(a); const y = versionKey(b);
  if (!x || !y) return null;
  const i = x.findIndex((v, k) => v !== y[k]);
  return i < 0 ? 0 : i === 4 ? sign(x[4].localeCompare(y[4])) : sign(x[i] - y[i]);
}
/** `version` nằm trong [min, below) — dải lõi đã thử của Platform tooling. */
export const inTestedRange = (version, r) => compareVersions(version, r.min) >= 0 && compareVersions(version, r.below) < 0;

/** Đường dẫn tương đối kiểu posix, không `..`, không tuyệt đối, không ký tự lạ. */
export const safeRelPath = (p) => typeof p === 'string' && /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(p) && !p.split('/').includes('..');

function pinErrors(key, pin, { tag = false } = {}) {
  const at = `inheritance.${key}`;
  if (!isObj(pin)) return [`${at}: missing`];
  return [
    ...(pin.repo === TRUSTED_REPOS[key] ? [] : [`${at}.repo: ${pin.repo} is not the trusted source ${TRUSTED_REPOS[key]}`]),
    ...(HEX40.test(pin.commit ?? '') ? [] : [`${at}.commit: not a full 40-character commit`]),
    ...(!tag || /^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(pin.release ?? '') ? [] : [`${at}.release: not a release tag (vX.Y.Z)`]),
  ];
}
function rangeErrors(r) {
  const at = 'inheritance.platform_tooling.tested_core';
  if (!isObj(r)) return [`${at}: missing`];
  if (compareVersions(r.min, r.below) === null) return [`${at}: min / below must be versions`];
  return compareVersions(r.min, r.below) < 0 ? [] : [`${at}: min ${r.min} is not below ${r.below}`];
}
function templateErrors(t) {
  const at = 'inheritance.managed_templates';
  if (!isObj(t) || !isObj(t.agents_block)) return [`${at}.agents_block: missing`];
  const b = t.agents_block;
  return [
    ...(b.repo === 'platform_tooling' ? [] : [`${at}.agents_block.repo: must be platform_tooling`]),
    ...(safeRelPath(b.path) ? [] : [`${at}.agents_block.path: untrusted path ${JSON.stringify(b.path)}`]),
    ...(HEX64.test(b.sha256 ?? '') ? [] : [`${at}.agents_block.sha256: not a sha256`]),
  ];
}
const opErrors = (at, ops) => (Array.isArray(ops) ? ops : [ops]).filter((o) => !Object.hasOwn(OPERATIONS, o)).map((o) => `${at}: operation ${JSON.stringify(o)} is not in the CLI allowlist`);
/** Luật cho một năng lực: (năng lực, tiền tố) ⇒ lỗi. Thêm luật = thêm một dòng. */
const CAPABILITY_RULES = [
  (c, at) => (CAP_ID.test(c.id ?? '') ? [] : [`${at}.id: invalid ${JSON.stringify(c.id)}`]),
  (c, at) => (DIMENSIONS.includes(c.dimension) ? [] : [`${at}.dimension: ${c.dimension} is not one of the six dimensions`]),
  (c, at) => (APPLICABILITY.includes(c.applicability) ? [] : [`${at}.applicability: must be ${APPLICABILITY.join(' | ')}`]),
  (c, at) => (c.standard === null || STANDARD.test(c.standard ?? '') ? [] : [`${at}.standard: invalid ${JSON.stringify(c.standard)}`]),
  (c, at) => (c.entrypoint === null ? [] : opErrors(`${at}.entrypoint`, c.entrypoint)),
  (c, at) => (Array.isArray(c.checks) ? opErrors(`${at}.checks`, c.checks) : [`${at}.checks: must be an array`]),
];
function capabilityErrors(c, i) {
  const at = `inheritance.capabilities[${i}]`;
  return isObj(c) ? CAPABILITY_RULES.flatMap((rule) => rule(c, at)) : [`${at}: not an object`];
}
/** Mỗi chiều: có ít nhất một năng lực, hoặc NOT_APPLICABLE kèm lý do — không cả hai, không bỏ trống (ADR-0019 D5). */
function coverageErrors(caps, na) {
  const covered = new Set(caps.map((c) => c?.dimension));
  const naMap = isObj(na) ? na : {};
  return [
    ...Object.keys(naMap).filter((d) => !DIMENSIONS.includes(d)).map((d) => `inheritance.not_applicable.${d}: not a dimension`),
    ...DIMENSIONS.flatMap((d) => {
      const reason = naMap[d];
      if (covered.has(d) && reason !== undefined) return [`inheritance: ${d} has capabilities and is also not_applicable`];
      if (!covered.has(d) && !(typeof reason === 'string' && reason.trim())) return [`inheritance: dimension ${d} has no capability and no not_applicable reason`];
      return [];
    }),
  ];
}
const duplicateIds = (caps) => [...new Set(caps.map((c) => c?.id).filter((id, i, a) => id && a.indexOf(id) !== i))].map((id) => `inheritance.capabilities: duplicate id ${id}`);

/**
 * Kiểm hình dạng hồ sơ (không cần mạng, không cần bản sao repo nào). `coreVersion` = phiên bản bản phát hành chứa hồ sơ:
 * ngoài dải lõi đã thử của Platform tooling ⇒ tổ hợp không được hỗ trợ ⇒ lỗi. Trả mảng lỗi (rỗng = hợp lệ).
 */
export function validateInheritance(p, { coreVersion } = {}) {
  if (!isObj(p)) return ['inheritance: not an object'];
  if (p.schema !== INHERITANCE_SCHEMA) return [`inheritance.schema: ${p.schema} ≠ ${INHERITANCE_SCHEMA}`];
  const caps = Array.isArray(p.capabilities) ? p.capabilities : [];
  const range = isObj(p.platform_tooling) ? p.platform_tooling.tested_core : undefined;
  const errs = [
    ...pinErrors('platform_tooling', p.platform_tooling), ...rangeErrors(range),
    ...pinErrors('agentless', p.agentless, { tag: true }), ...templateErrors(p.managed_templates),
    ...(caps.length ? [] : ['inheritance.capabilities: empty']), ...caps.flatMap(capabilityErrors), ...duplicateIds(caps), ...coverageErrors(caps, p.not_applicable),
  ];
  if (!errs.length && coreVersion && !inTestedRange(coreVersion, range)) errs.push(`inheritance: core ${coreVersion} is outside the Platform tooling tested range [${range.min}, ${range.below}) — unsupported combination`);
  return errs;
}
