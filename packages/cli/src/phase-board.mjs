// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-20 09:13 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 — bảng điểm của MỘT phase (docs/phases/SCOREBOARD-PHASE.md), hàm thuần: không đọc đĩa, không gọi git.
//   Đưa từ open-ketoan (S014-17 / S014-18, scripts/scoreboard-phase.mjs) lên lõi; khuôn scoreboard.json giữ nguyên. Thêm: kết quả từ Evidence Ledger, hai bộ ký hiệu checklist.
//   Khác phase-scoreboard.mjs (chỉ số PHASE-009 từ biên nhận, --cohort): hai bảng không thay nhau.

export const BOARD_CONTRACT = 'bizcity_phase_scoreboard@1';
const LABEL = { DAT: 'ĐẠT', DO: '**ĐỎ**', CHUA: 'CHƯA CHẠY' };
/** Ký hiệu trạng thái lát → điểm. null = hoãn, không vào mẫu số. */
const MARKS = new Map([['☑', 1], ['✅', 1], ['◐', 0.5], ['🟡', 0.5], ['☐', 0], ['⊘', 0], ['⛔', 0], ['⏸', null]]);
const MARK_RE = new RegExp([...MARKS.keys()].join('|'), 'u');

export const stampOf = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours() % 12 || 12)}:${p(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};

const CASE_RULES = [
  [(c) => !c?.id || !c.ten, () => 'mỗi ca cần id và ten'],
  [(c) => c.ket_qua !== undefined || c.kq !== undefined, (c) => `ca ${c.id}: scoreboard.json chỉ giữ ánh xạ, không giữ kết quả`],
  [(c) => c.bang_chung && !c.test?.file && !(c.bang_chung.tep && c.bang_chung.luc), (c) => `ca ${c.id}: bang_chung cần { tep, luc }`],
];
/** scoreboard.json đã parse ⇒ ném Error khi sai khuôn. */
export function checkBoardJson(D) {
  if (D?.contract !== BOARD_CONTRACT) throw new Error(`scoreboard.json phải có contract "${BOARD_CONTRACT}"`);
  if (!Array.isArray(D.ca)) throw new Error('scoreboard.json thiếu mảng "ca"');
  const ids = new Set();
  for (const c of D.ca) {
    const broken = CASE_RULES.find(([bad]) => bad(c));
    if (broken) throw new Error(broken[1](c));
    if (ids.has(c.id)) throw new Error(`trùng ca ${c.id}`);
    ids.add(c.id);
  }
}

const bare = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim();
const cellsOf = (line) => line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split(/(?<!\\)\|/);
const isRule = (line) => /^\s*\|[\s|:-]+\|?\s*$/.test(line);
const statusColumn = (cells) => cells.findIndex((c) => /^(trạng thái|status)$/i.test(bare(c)));

const shorten = (s) => (s.length > 110 ? `${s.slice(0, 107)}…` : s);
/** Nội dung lát = ô dài nhất, trừ ô mã và ô trạng thái. */
const longest = (cells, col) => bare(cells.slice(1).filter((_, i) => i + 1 !== col).sort((a, b) => b.length - a.length)[0] ?? '');

const STEP_ID = /^[A-Z][A-Z0-9]*(?:-[0-9A-Za-z.]+)+$/;
function stepOf(cells, col) {
  const id = bare(cells[0] ?? '');
  if (!STEP_ID.test(id)) return null;
  const cell = bare(cells[col >= 0 ? col : cells.length - 1] ?? '');
  const mark = MARK_RE.exec(cell)?.[0];
  if (!mark && col < 0) return null; // bảng không có cột trạng thái và không có ký hiệu ⇒ không phải bảng lát
  return { id, viec: shorten(longest(cells, col)), kyHieu: mark ?? '☐', s: mark ? MARKS.get(mark) : 0 };
}
/** Các lát trong checklist: ô đầu là mã (`S007-1`, `UIU-00`), trạng thái là ký hiệu ĐẦU TIÊN của cột "Trạng thái" / "Status" (không có tiêu đề ⇒ ô cuối). */
export function readSteps(checklist) {
  const steps = []; let col = -1; let prev = '';
  for (const line of String(checklist ?? '').split(/\r?\n/)) {
    if (!line.trimStart().startsWith('|')) { col = -1; prev = ''; continue; }
    if (isRule(line)) col = statusColumn(cellsOf(prev));
    else { const step = stepOf(cellsOf(line), col); if (step) steps.push(step); }
    prev = line;
  }
  return steps;
}

const NOT_RUN = new Set(['pending', 'skipped', 'todo', 'disabled']);
const slash = (s) => String(s ?? '').replaceAll('\\', '/');
const sameFile = (full, file) => full === file || full.endsWith(`/${file}`);
/** Một ca viết `it.fails` mà test xanh nghĩa là lỗ còn ⇒ ĐỎ; test đỏ cũng ĐỎ. */
const verdict = (c, oks, source, at) => ({ kq: !c.test.it_fails && oks.every(Boolean) ? 'DAT' : 'DO', bc: `${source}: ${oks.length} test${c.test.it_fails ? ' (it.fails: lỗ còn)' : ''}`, luc: at });

/** Báo cáo `vitest --reporter=json` ⇒ { id: kết quả }. Ca không có trong báo cáo thì không có khoá. */
export function fromVitest(D, report, { name, at }) {
  if (!Array.isArray(report?.testResults)) throw new Error('báo cáo phải là vitest --reporter=json');
  const tests = report.testResults.flatMap((f) => (f.assertionResults ?? []).filter((a) => !NOT_RUN.has(a.status)).map((a) => ({ file: slash(f.name), ten: a.fullName ?? a.title ?? '', ok: a.status === 'passed' })));
  const out = {};
  for (const c of D.ca.filter((x) => x.test?.file)) {
    const oks = tests.filter((t) => sameFile(t.file, c.test.file) && (!c.test.ten || t.ten.includes(c.test.ten))).map((t) => t.ok);
    if (oks.length) out[c.id] = verdict(c, oks, name, at);
  }
  return out;
}

/** Dòng ca trong log của node:test (reporter spec): ✔ đạt, ✖ trượt; ca bỏ qua (﹣) không tính. */
function namedOks(log, ten) {
  return String(log ?? '').split(/\r?\n/).flatMap((l) => { const m = /^\s*([✔✖]) (.*)$/u.exec(l); return m && m[2].includes(ten) && !/# (SKIP|TODO)/.test(m[2]) ? [m[1] === '✔'] : []; });
}
const fileOks = (f) => (f.notRun || (!f.failed && !f.passed) ? [] : [!f.failed]);
/**
 * Kết quả từ lượt `bizcity-test` trong Evidence Ledger, MỚI NHẤT trước. `runs`: [{ run_id, at, commit, files: [{ path, failed, passed, notRun, log() }] }].
 * Ca có `ten`: đọc đúng ca đó trong log của mẻ; không thấy tên ⇒ coi như chưa chạy, không lấy kết quả cả tệp thay.
 */
export function fromLedger(D, runs) {
  const out = {};
  for (const c of D.ca.filter((x) => x.test?.file)) {
    for (const r of runs) {
      const oks = r.files.filter((f) => sameFile(f.path, c.test.file)).flatMap((f) => (c.test.ten ? namedOks(f.log(), c.test.ten) : fileOks(f)));
      if (!oks.length) continue;
      out[c.id] = verdict(c, oks, `${r.run_id} @ ${r.commit.slice(0, 8)}`, r.at);
      break;
    }
  }
  return out;
}

const byHand = (c, hasFile) => (c.bang_chung && !c.test?.file && hasFile(c.bang_chung.tep) ? { kq: c.bang_chung.ket_qua === 'DO' ? 'DO' : 'DAT', bc: c.bang_chung.tep, luc: c.bang_chung.luc } : null);
const NEVER = { kq: 'CHUA', bc: '', luc: '' };
const esc = (s) => String(s).replace(/(?<!\\)\|/g, '\\|');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---|').join('')}`, ...rows.map((r) => `| ${r.join(' | ')} |`), ''];

function optionsPart(pa) {
  if (!pa?.tieu_chi?.length) return [];
  const cols = Object.keys(pa.tieu_chi[0]).filter((k) => k !== 'ten' && k !== 'ts');
  const score = (p, w) => pa.tieu_chi.reduce((s, t) => s + (w[t.ten] ?? t.ts) * t[p], 0) / pa.tieu_chi.reduce((s, t) => s + (w[t.ten] ?? t.ts), 0);
  const row = (k) => { const d = cols.map((p) => score(p, k.doi_trong_so ?? {})); const top = Math.max(...d); return [k.ten, ...d.map((x) => { const v = x.toFixed(2).replace('.', ','); return x === top ? `**${v}**` : v; })]; };
  return ['## Phương án', '', `Đang theo: **${pa.chon ?? '—'}**.`, '', ...table(['Tiêu chí', 'Trọng số', ...cols], pa.tieu_chi.map((t) => [t.ten, `${t.ts}%`, ...cols.map((p) => t[p])])),
    ...table(['Kịch bản', ...cols], [{ ten: 'Trọng số gốc' }, ...(pa.kich_ban ?? [])].map(row))];
}

function measure(steps, cases) {
  const counted = steps.filter((b) => b.s !== null);
  const count = (k) => cases.filter((c) => c.kq === k).length;
  const ca = { dat: count('DAT'), do: count('DO'), chua: count('CHUA') };
  const stepShare = counted.length ? counted.reduce((s, b) => s + b.s, 0) / counted.length : 0;
  const diem = Math.round(100 * (0.4 * stepShare + 0.6 * (cases.length ? ca.dat / cases.length : 0)));
  return { counted, ca, diem, done: counted.length > 0 && cases.length > 0 && stepShare === 1 && ca.dat === cases.length };
}
/** Điểm làm tròn lên 100 khi chưa xong sẽ đọc nhầm là xong ⇒ chặn ở 99. */
const shown = (m) => (m.done ? 100 : Math.min(99, m.diem));

function overview(m, steps, cases) {
  const n = (s) => m.counted.filter((b) => b.s === s).length;
  const red = cases.filter((c) => c.kq === 'DO');
  const regress = red.filter((c) => c.nhom === 'nen').map((c) => c.id);
  const next = m.counted.find((b) => b.s !== 1) ?? cases.find((c) => c.kq !== 'DAT');
  const held = steps.length - m.counted.length;
  return ['## Tổng quan', '', ...table(['Chỉ số', 'Giá trị'], [
    ['Điểm', `**${shown(m)} / 100**${m.done ? ' · hoàn tất' : ''}`],
    ['Lát', `${n(1)} xong · ${n(0.5)} đang làm · ${n(0)} chưa / ${m.counted.length}${held ? ` (+${held} hoãn)` : ''}`],
    ['Ca nghiệm thu', `${m.ca.dat} đạt · ${m.ca.do} đỏ · ${m.ca.chua} chưa chạy / ${cases.length}`],
    ['Lỗi đã chứng minh, chưa sửa', red.map((c) => c.id).join(', ') || '—'],
    ['Ca nền hồi quy', regress.length ? `**CÓ: ${regress.join(', ')}**` : 'không'],
    ['Việc tiếp', next ? `${next.id} ${esc(next.viec && next.kyHieu ? next.viec : next.ten)}` : '—'],
  ])];
}

const caseRow = (c) => [c.id, esc(c.ten), c.nhom ?? '—', c.viec ?? '—', LABEL[c.kq], c.bc || (c.test?.file ? `\`${c.test.file}\`` : '—'), c.luc || '—'];
const historyRow = (h) => [h.luc, h.lan_chay_test ?? '—', h.diem, `${h.ca.dat} / ${h.ca.do} / ${h.ca.chua}`];
/** Kết quả của một ca: bằng chứng tay → lượt chạy mới → lần trước (chỉ ca có test) → chưa chạy. */
const resultOf = (c, { fresh, before, hasFile }) => byHand(c, hasFile) ?? fresh[c.id] ?? (c.test?.file ? before[c.id] : null) ?? NEVER;

/**
 * Dựng bảng. `history`: các dòng scoreboard-lich-su.jsonl; `fresh`: kết quả mới theo id; `hasFile(tep)`: tệp bằng chứng có thật không.
 * Ca không có kết quả mới thì giữ kết quả lần trước; chưa từng có ⇒ CHƯA CHẠY (tính 0).
 */
export function buildBoard({ phase, D, checklist, history = [], fresh = {}, ranAt = null, hasFile, now }) {
  const steps = readSteps(checklist);
  const { luc: _at, ...last } = history.at(-1) ?? {};
  const cases = D.ca.map((c) => ({ ...c, ...resultOf(c, { fresh, before: last.ket_qua ?? {}, hasFile }) }));
  const m = measure(steps, cases);
  const state = { lan_chay_test: ranAt ?? last.lan_chay_test ?? null, diem: shown(m), ca: m.ca, ket_qua: Object.fromEntries(cases.map((c) => [c.id, { kq: c.kq, bc: c.bc, luc: c.luc }])) };
  const line = JSON.stringify(last) === JSON.stringify(state) ? null : { luc: now, ...state };
  const md = [`# ${phase} — Scoreboard`, '',
    `<!-- Tệp SINH TỰ ĐỘNG: bizcity phase scoreboard ${phase} --write (docs/phases/SCOREBOARD-PHASE.md). Không sửa tay: sửa scoreboard.json / checklist rồi chạy lại. -->`, '',
    'Điểm = 40% lát (xong = 1 · đang làm = 0,5 · chưa / bị chặn = 0 · hoãn không tính) + 60% ca nghiệm thu (CHƯA CHẠY tính 0).', '',
    ...overview(m, steps, cases),
    '## Lát (theo checklist)', '', ...table(['Mã', 'Nội dung', 'Trạng thái'], steps.map((b) => [b.id, esc(b.viec.replaceAll('\\|', '|')), b.kyHieu])),
    '## Ca nghiệm thu', '', ...table(['Ca', 'Nội dung', 'Nhóm', 'Lát', 'Kết quả', 'Bằng chứng', 'Lúc chạy'], cases.map(caseRow)),
    ...optionsPart(D.phuong_an),
    '## Lịch sử', '', ...table(['Lúc sinh', 'Test chạy lúc', 'Điểm', 'Ca đạt / đỏ / chưa'], (line ? [...history, line] : history).slice(-10).map(historyRow)),
  ].join('\n');
  return { md, line, summary: { phase, score: shown(m), done: m.done, cases: m.ca, steps: { done: m.counted.filter((b) => b.s === 1).length, total: m.counted.length } } };
}

/** So hai bản, bỏ mục Lịch sử (có giờ sinh). */
export const withoutHistory = (s) => String(s ?? '').replace(/\r\n/g, '\n').replace(/## Lịch sử[\s\S]*$/, '');
