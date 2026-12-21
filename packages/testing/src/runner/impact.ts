// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 05:59 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — vùng ảnh hưởng tệp-mức của từng tệp test, SUY từ mã (không sổ, không khai tay):
//   cạnh = import / export-from / import('lit') / require('lit') + new URL('lit', import.meta.url) + chuỗi đường dẫn repo trong mã (tệp hoặc thư mục).
//   Cạnh tới thư mục ⇒ mọi tệp đổi trong đó đều chạm. `dist/**.js` ánh xạ về `src/**.ts` của cùng gói; `@bizcity/<gói>[/<lối vào>]` qua package.json của workspace.
//   Không chắc (import động không cố định, quét thư mục không rõ gốc, đích không có) ⇒ tệp `broad` ⇒ test luôn chạy. Đổi tệp toàn cục ⇒ fallback: full.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/** Version of the analysis rules; a cached analysis from another version is never reused. */
export const IMPACT_ANALYZER = 'atm-impact@1';

const CODE = /\.(?:[cm]?[jt]sx?)$/;
const STATIC_IMPORT = /\b(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?['"]([^'"\n]+)['"]/g;
const DYNAMIC_LIT = /\b(?:import|require)\(\s*['"]([^'"\n]+)['"]\s*\)/g;
const DYNAMIC_ANY = /(?<![\w.$])(?:import|require)\(\s*(?!['"`]|new URL|\w+\s*\??:)/g;
// [2026-12-19 06:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — thẻ trong mã của tệp quét thư mục: `@bizcity-impact scans runtime | caller | sql | <đường dẫn>`
//   runtime = chỉ dữ liệu lúc chạy (không nằm trong git); caller = thư mục do bên gọi truyền vào (cạnh nằm ở bên gọi); sql = chỉ tệp .sql (đã là thay đổi toàn cục).
const IMPACT_TAG = /@bizcity-impact\s+scans\s+([^\n*]+)/g;
// [2026-12-21 07:30 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — thẻ `@bizcity-impact imports <thư mục>`: tệp nạp mô-đun bằng đường dẫn tính lúc chạy (import(biến)) khai thư mục mà nó nạp.
//   Khai ⇒ không còn broad; cạnh = thư mục + mọi tệp mã dưới đó (để theo import tiếp). Không có trong cây ⇒ vẫn broad.
const IMPORT_TAG = /@bizcity-impact\s+imports\s+([^\n*]+)/g;
const URL_LIT = /new URL\(\s*['"]([^'"\n]+)['"]\s*,\s*import\.meta\.url\s*\)/g;
// đoạn chữ dạng đường dẫn repo trong chuỗi / template: "docs/trust/x.json", `${ROOT}packages/platform/src/`
const PATH_LIT = /['"`}]((?:\.{1,2}\/)*[\w@.-]+(?:\/[\w@.-]+)+\/?)(?=['"`$])/g;
// [2026-12-19 06:06 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — liệt kê tệp bằng git (ls-files / ls-tree / grep): đọc cả cây đã theo dõi ⇒ cạnh tới gốc repo
const GIT_LIST = /['"](?:ls-files|ls-tree|grep)['"]/;
const SCAN = /\b(?:readdirSync|readdir|opendirSync|opendir|globSync|glob)\s*\(/;

/**
 * What one source file depends on, read from its text only.
 * @bizcity-role TST
 */
export interface FileScan {
  /** Module specifiers as written: relative (`./x`) or bare (`@bizcity/platform/core`). Unresolvable ⇒ broad. */
  specs: string[];
  /** Path literals (`new URL('lit', import.meta.url)`, "docs/x.json", tag paths). Missing from the tree ⇒ ignored: a commit cannot change a file that is not there. */
  paths: string[];
  /** Why the file cannot be fully followed (non-literal dynamic import). */
  broad: string[];
  /** The file lists directories (readdir / glob): it is broad unless one of its references resolves to a directory or it carries an `@bizcity-impact scans` tag. */
  scans: boolean;
  /** Paths named by an `@bizcity-impact scans` tag: directories here always count. */
  tagPaths: string[];
  /** Directories named by an `@bizcity-impact imports` tag: the computed import loads code from there. */
  importPaths: string[];
  /** The file lists directories at all (readdir / glob). A directory literal in a file that never lists one is only a location, not a dependency. */
  lists: boolean;
  /** The file lists tracked files through git: it depends on the whole repository. */
  gitList: boolean;
}

/**
 * Read the dependency references of one code file. Pure: same text ⇒ same result.
 * @bizcity-role TST
 */
export function scanText(raw: string): FileScan {
  // [2026-12-19 06:02 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — bỏ dòng chú thích (// … , * … , /* …) trước khi đọc: ví dụ trong docblock không phải cạnh.
  //   Không gỡ khối /* */ bằng regex vì chuỗi glob như 'src/**/*.ts' chứa '/*'.
  const text = raw.split(/\r?\n/).filter((l) => !/^\s*(?:\/\/|\*|\/\*)/.test(l)).join('\n');
  const specs = matches(text, [STATIC_IMPORT, DYNAMIC_LIT]);
  const paths = matches(text, [URL_LIT, PATH_LIT]).filter((p) => !specs.includes(p));
  const tags = [...raw.matchAll(IMPACT_TAG)].flatMap((m) => m[1]!.split(/[\s,]+/).filter(Boolean));
  const tagPaths = tags.filter((v) => !TAG_WORDS.includes(v)).sort();
  // [2026-12-19 06:23 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — regex /g có lastIndex: dùng search() thay test() để không giữ trạng thái giữa hai tệp
  const importPaths = [...raw.matchAll(IMPORT_TAG)].flatMap((m) => m[1]!.split(/\s[—–-]\s|\s\(/)[0]!.split(/[\s,]+/).filter(Boolean)).sort(); // prose after ` — ` / ` - ` / ` (` is not a path
  const broad = text.search(DYNAMIC_ANY) >= 0 && importPaths.length === 0 ? ['dynamic import with a computed path'] : [];
  const lists = SCAN.test(text);
  const tagged = raw.search(IMPACT_TAG) >= 0;
  return { specs, paths, broad, scans: lists && !tagged, tagPaths, importPaths, lists, gitList: GIT_LIST.test(text) };
}

const TAG_WORDS = ['runtime', 'caller', 'sql'];
/** Distinct first capture groups of several regexes, sorted. */
function matches(text: string, res: RegExp[]): string[] {
  return [...new Set(res.flatMap((re) => [...text.matchAll(re)].map((m) => m[1]!)))].sort();
}

/** A resolved edge: a repo file, or a repo directory (every file under it). */
export type Edge = { kind: 'file' | 'dir'; path: string };

/** Workspace packages: name ⇒ directory (repo-relative) and `exports` map. */
export interface Workspace {
  packages: Map<string, { dir: string; exports: Record<string, unknown> | string | undefined }>;
  /** Files and directories of the tree (git tracked + untracked, not ignored), or null ⇒ ask the disk. */
  tree?: Tree | null;
}

/** The repository tree held in memory: one `git ls-files` instead of thousands of existsSync calls. */
export interface Tree { files: Set<string>; dirs: Set<string> }

/**
 * Files git would show for the repository (tracked + untracked, not ignored). Ignored files (build output, node_modules,
 * runtime data) are left out on purpose: a commit cannot change them. Not a git repository ⇒ null.
 * @bizcity-role TST
 */
export function readTree(repoRoot: string): Tree | null {
  // [2026-12-19 07:20 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-5a — 70 % thời gian phân tích là existsSync/statSync; một lần ls-files + tra bộ nhớ thay cho đệm
  const r = spawnSync('git', ['-C', repoRoot, 'ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return null;
  const files = new Set(r.stdout.split('\0').filter(Boolean));
  const dirs = new Set<string>(['']);
  for (const file of files) for (let i = file.indexOf('/'); i >= 0; i = file.indexOf('/', i + 1)) dirs.add(file.slice(0, i));
  return { files, dirs };
}

/**
 * Read `packages/*`, `examples/*`, `apps/*` package.json names of a repo.
 * @bizcity-role TST
 */
export function readWorkspace(repoRoot: string): Workspace {
  const packages = new Map<string, { dir: string; exports: Record<string, unknown> | string | undefined }>();
  for (const top of ['packages', 'examples', 'apps']) {
    const base = path.join(repoRoot, top);
    const dirs = existsSync(base) ? readdirSync(base) : [];
    for (const d of dirs) {
      const j = readJson(path.join(base, d, 'package.json'));
      if (j?.name) packages.set(j.name, { dir: `${top}/${d}`, exports: j.exports });
    }
  }
  return { packages, tree: readTree(repoRoot) };
}

/** package.json hỏng hoặc không có ⇒ null: coi như không có gói đó; import tới nó sẽ là broad. */
function readJson(file: string): { name?: string; exports?: Record<string, unknown> | string } | null {
  if (!existsSync(file)) return null;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

const posix = (p: string): string => p.split(path.sep).join('/');
const EXT = ['', '.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.json', '/index.ts', '/index.js', '/index.mjs'];

/** dist/**.js ⇒ src/**.ts của cùng gói (dist không nằm trong git). */
function distToSrc(rel: string): string[] {
  const i = rel.indexOf('/dist/');
  if (i < 0) return [];
  const src = `${rel.slice(0, i)}/src/${rel.slice(i + 6)}`;
  return [src.replace(/\.d\.ts$|\.[cm]?js$/, '.ts'), src.replace(/\.d\.ts$|\.[cm]?js$/, '.tsx'), src];
}

/**
 * Resolve one reference of `fromFile` (repo-relative) to an edge. `null` = outside the repo or a dependency package
 * (a change there shows up in the lockfile, a global file). `'unresolved'` = it should be in the repo but is not found.
 * @bizcity-role TST
 */
export function resolveSpec(repoRoot: string, ws: Workspace, fromFile: string, spec: string): Edge | 'unresolved' | null {
  if (spec.startsWith('node:')) return null;
  // [2026-12-21 07:55 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — hậu tố của bundler (`./x.md?raw`, `?url`, `?inline`) không thuộc tên tệp: bỏ đi để tìm đúng tệp
  spec = spec.replace(/\?[\w&=.-]*$/, '');
  const root: Root = { dir: repoRoot, tree: ws.tree ?? null };
  if (spec === '.' || spec === '..' || spec.startsWith('./') || spec.startsWith('../')) return resolveRelative(root, fromFile, spec);
  const bare = /^(@[^/]+\/[^/]+|[^@/][^/]*)(\/.*)?$/.exec(spec);
  const pkg = bare ? ws.packages.get(bare[1]!) : undefined;
  if (pkg) return resolvePackage(root, pkg, bare![2]);
  return resolveLiteral(root, fromFile, spec);
}

function resolvePackage(root: Root, pkg: { dir: string; exports: Record<string, unknown> | string | undefined }, rest: string | undefined): Edge | 'unresolved' {
  const sub = rest ? `.${rest}` : '.';
  const target = exportTarget(pkg.exports, sub) ?? (sub === '.' ? 'dist/index.js' : sub.slice(2));
  return tryAll(root, posix(path.normalize(`${pkg.dir}/${target}`))) ?? 'unresolved';
}

/** Đường dẫn tính từ gốc repo (hoặc gốc gói) viết trong chuỗi ("docs/trust/x.json", `${ROOT}packages/platform/src/`): chỉ nhận khi có thật. */
function resolveLiteral(root: Root, fromFile: string, spec: string): Edge | null {
  if (!spec.includes('/')) return null;
  const lit = spec.replace(/\/$/, '');
  const pkgRoot = packageRoot(fromFile);
  return tryAll(root, lit) ?? (pkgRoot ? tryAll(root, `${pkgRoot}/${lit}`) : null);
}

function resolveRelative(root: Root, fromFile: string, spec: string): Edge | 'unresolved' | null {
  const rel = posix(path.normalize(path.join(path.dirname(fromFile), spec)));
  if (rel.startsWith('..')) return null;
  if (rel === '.' || rel === '') return tryAll(root, '') ?? { kind: 'dir', path: '' };
  return tryAll(root, rel) ?? 'unresolved';
}

const packageRoot = (file: string): string | undefined => /^((?:packages|examples|apps)\/[^/]+)\//.exec(file)?.[1];

/** A repo path as an edge, or null when it is not there. */
interface Root { dir: string; tree: Tree | null }

function edgeAt(root: Root, rel: string): Edge | null {
  const clean = rel.replace(/\/$/, '');
  if (root.tree) {
    if (root.tree.files.has(clean)) return { kind: 'file', path: clean };
    return root.tree.dirs.has(clean) ? { kind: 'dir', path: clean } : null;
  }
  const abs = path.join(root.dir, rel);
  if (!existsSync(abs)) return null;
  return { kind: statSync(abs).isDirectory() ? 'dir' : 'file', path: rel.replace(/\/$/, '') };
}

const TS_TWINS = [['.js', '.ts'], ['.js', '.tsx'], ['.mjs', '.mts'], ['.cjs', '.cts']] as const;
/** Candidate files for one written path, in order; `fileOnly` = a directory there does not count. */
function candidates(rel: string): { rel: string; fileOnly: boolean }[] {
  // [2026-12-19 06:02 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — dist có trên đĩa sau build nhưng không nằm trong git: luôn ưu tiên src của cùng gói
  const src = distToSrc(rel);
  // [2026-12-19 06:02 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — quy ước TS: import viết '.js' trỏ tệp '.ts' cùng chỗ
  const twins = TS_TWINS.filter(([js]) => rel.endsWith(js)).map(([js, ts]) => rel.slice(0, -js.length) + ts);
  return [
    ...src.map((r) => ({ rel: r, fileOnly: true })),
    ...twins.map((r) => ({ rel: r, fileOnly: false })),
    ...EXT.map((e) => ({ rel: rel + e, fileOnly: e !== '' })),
    ...src.map((r) => ({ rel: r, fileOnly: false })),
  ];
}

function tryAll(root: Root, rel: string): Edge | null {
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  for (const c of candidates(rel)) {
    const hit = edgeAt(root, c.rel);
    if (hit && (hit.kind === 'file' || !c.fileOnly)) return hit;
  }
  return null;
}

/** A path named by an `@bizcity-impact scans` tag: the file's directory, then its package root, then the repo root. */
function resolveTag(root: Root, fromFile: string, p: string): Edge | null {
  const lit = p.replace(/\/$/, '');
  const bases = [path.dirname(fromFile), packageRoot(fromFile), ''].filter((b): b is string => b !== undefined);
  const rels = bases.map((b) => posix(path.normalize(b ? `${b}/${lit}` : lit))).filter((r) => !r.startsWith('..'));
  for (const rel of rels) { const hit = edgeAt(root, rel); if (hit) return hit; }
  return null;
}

function exportTarget(exp: Record<string, unknown> | string | undefined, sub: string): string | null {
  if (!exp) return null;
  if (typeof exp === 'string') return sub === '.' ? exp : null;
  // điều kiện 'development' trỏ src: ưu tiên; rồi import / default / types
  const pick = (x: unknown): string | null => {
    if (typeof x === 'string') return x;
    if (!x || typeof x !== 'object') return null;
    const o = x as Record<string, unknown>;
    return pick(o.development ?? o.import ?? o.default ?? o.types);
  };
  const map = exp as Record<string, unknown>;
  if (sub in map) return pick(map[sub]);
  // [2026-12-19 06:02 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — mẫu ký tự đại diện của exports: "./*": "./src/*.ts"
  for (const [k, v] of Object.entries(map)) {
    const mid = starMatch(k, sub);
    const t = mid === null ? null : pick(v);
    if (t) return t.replace('*', mid!);
  }
  return null;
}

/** What `*` stands for when export key `k` ("./*") matches `sub`, or null. */
function starMatch(k: string, sub: string): string | null {
  const star = k.indexOf('*');
  if (star < 0 || !sub.startsWith(k.slice(0, star)) || !sub.endsWith(k.slice(star + 1))) return null;
  return sub.slice(star, sub.length - (k.length - star - 1));
}

/** Changes that no import graph can bound: lockfiles, package manifests, compiler / runner config, SQL and migrations, the runner itself. */
export const GLOBAL_RULES: ReadonlyArray<{ test: (f: string) => boolean; why: string }> = [
  { test: (f) => /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|pnpm-workspace\.yaml|\.npmrc)$/.test(f), why: 'dependency lock / workspace' },
  { test: (f) => /(^|\/)package\.json$/.test(f), why: 'package manifest' },
  { test: (f) => /(^|\/)tsconfig[^/]*\.json$/.test(f), why: 'compiler config' },
  { test: (f) => /(^|\/)(bizcity\.test\.json|vitest\.config\.[cm]?[jt]s|\.env[^/]*)$/.test(f), why: 'test / environment config' },
  { test: (f) => /\.sql$/.test(f) || /(^|\/)migrations?\//.test(f), why: 'SQL / migration' },
  { test: (f) => f.startsWith('packages/testing/'), why: 'the test runner itself' },
];

/** The impact area of one test file. */
export interface TestReach {
  /** Repo-relative files and directories reached, with the file that referenced each (for the reason chain). */
  files: Map<string, string | null>;
  dirs: Map<string, string>;
  broad: string[];
}

/**
 * Walk the references of every test file (repo-relative), sharing one scan per file. `read` returns a file's text
 * (or null when unreadable), so a cache can stand in front of the disk.
 * @bizcity-role TST
 */
export function reachOf(repoRoot: string, tests: string[], read: (rel: string) => FileScan | null, ws = readWorkspace(repoRoot)): Map<string, TestReach> {
  // [2026-12-19 06:02 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — cạnh của mỗi tệp phân giải MỘT lần cho mọi test; tệp quét thư mục chỉ broad khi không cạnh nào của nó là thư mục
  const memo = new Map<string, FileEdges>();
  const edgesOf = (f: string): FileEdges => {
    let hit = memo.get(f);
    if (!hit) { hit = fileEdges(repoRoot, ws, f, read(f)); memo.set(f, hit); }
    return hit;
  };
  return new Map(tests.map((t) => [t, walk(t, edgesOf)]));
}

interface FileEdges { edges: Edge[]; broad: string[] }

/** Edges and doubts of one file. */
function fileEdges(repoRoot: string, ws: Workspace, f: string, scan: FileScan | null): FileEdges {
  if (!scan) return { edges: [], broad: [`${f}: unreadable`] };
  const out: FileEdges = { edges: [], broad: scan.broad.map((b) => `${f}: ${b}`) };
  for (const s of scan.specs) specEdge(resolveSpec(repoRoot, ws, f, s), s, f, out);
  // [2026-12-19 06:06 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — chữ thư mục chỉ là cạnh khi tệp có liệt kê thư mục (hoặc thẻ khai): '../..' để băm hậu tố CSDL không phải phụ thuộc vào cả repo
  for (const p of scan.paths) {
    const e = resolveSpec(repoRoot, ws, f, p);
    if (isEdge(e) && (e.kind === 'file' || scan.lists)) out.edges.push(e);
  }
  if (scan.gitList) out.edges.push({ kind: 'dir', path: '' });
  // [2026-12-19 06:11 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — đường dẫn trong thẻ: thư mục của tệp ⇒ gốc gói ⇒ gốc repo. Không có trong cây ⇒ bỏ qua như chữ đường dẫn:
  //   commit không đổi được tệp không có; commit THÊM tệp vào đó thì cây đọc (sau thay đổi) đã có ⇒ cạnh có. (libraries/ ở gốc app: open-ketoan có, open-silk không)
  out.edges.push(...scan.tagPaths.map((p) => resolveTag({ dir: repoRoot, tree: ws.tree ?? null }, f, p)).filter(isEdge));
  for (const p of scan.importPaths) {
    const e = resolveTag({ dir: repoRoot, tree: ws.tree ?? null }, f, p);
    if (!isEdge(e) || e.kind !== 'dir' || e.path === '') { out.broad.push(`${f}: imports tag ${p} does not resolve to a directory of the tree`); continue; }
    out.edges.push(e);
    const pre = `${e.path}/`;
    for (const file of ws.tree ? ws.tree.files : walkDisk(repoRoot, e.path)) if (file.startsWith(pre) && CODE.test(file)) out.edges.push({ kind: 'file', path: file });
  }
  if (scan.scans && !out.edges.some((e) => e.kind === 'dir')) out.broad.push(`${f}: scans a directory whose root is not written in the file`);
  return out;
}

/** Not a git repository (no tree): list the files under a directory from the disk, skipping node_modules and dot-directories. */
function walkDisk(repoRoot: string, rel: string): string[] {
  const out: string[] = [];
  const go = (d: string): void => {
    for (const ent of readdirSync(path.join(repoRoot, d), { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
      const p = `${d}/${ent.name}`;
      if (ent.isDirectory()) go(p); else out.push(p);
    }
  };
  go(rel);
  return out.sort();
}

const isEdge = (e: Edge | 'unresolved' | null): e is Edge => e !== null && e !== 'unresolved';

/** An import that should be in the repo but is not found makes the file broad; a dependency package does not. */
function specEdge(e: Edge | 'unresolved' | null, spec: string, f: string, out: FileEdges): void {
  if (isEdge(e)) out.edges.push(e);
  else if (e === 'unresolved' && (spec.startsWith('.') || spec.startsWith('@bizcity/'))) out.broad.push(`${f}: cannot resolve ${spec}`);
}

/** Breadth-first walk of one test's references. */
function walk(t: string, edgesOf: (f: string) => FileEdges): TestReach {
  const reach: TestReach = { files: new Map<string, string | null>([[t, null]]), dirs: new Map<string, string>(), broad: [] };
  const queue = [t];
  for (let f = queue.shift(); f !== undefined; f = queue.shift()) {
    if (!CODE.test(f)) continue;
    const r = edgesOf(f);
    reach.broad.push(...r.broad);
    for (const e of r.edges) follow(e, f, reach, queue);
  }
  return reach;
}

function follow(e: Edge, from: string, reach: TestReach, queue: string[]): void {
  if (e.kind === 'dir') { if (!reach.dirs.has(e.path)) reach.dirs.set(e.path, from); return; }
  if (!reach.files.has(e.path)) { reach.files.set(e.path, from); queue.push(e.path); }
}

/** A code file the import graph can follow (.js / .mjs / .cjs / .ts / .tsx …). */
export const isCodeFile = (rel: string): boolean => CODE.test(rel);

/**
 * Roots of the import walk: the planned test files plus every code file a Trust Silk names that is not one of them
 * (a verifier such as `tools/stab-inherit.mjs`), so a change the verifier reaches can point at the Silk's tests.
 * @bizcity-role TST
 */
export function impactRoots(tests: string[], silkRefs: string[], repoRoot: string): string[] {
  // [2026-12-19 07:10 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4b — Silk nêu verifier ⇒ verifier cũng là gốc của đồ thị import
  const set = new Set(tests);
  const extra = silkRefs.filter((r) => isCodeFile(r) && !set.has(r) && existsSync(path.join(repoRoot, r)));
  return [...tests, ...[...new Set(extra)].sort()];
}

/**
 * Scan from disk (no cache).
 * @bizcity-role TST
 */
export const diskScan = (repoRoot: string) => (rel: string): FileScan | null => {
  try { return scanText(readFileSync(path.join(repoRoot, rel), 'utf8')); } catch { return null; }
};

/** Reason chain from a reached file back to the test: `src/a.ts ← src/b.ts ← test/x.test.mjs`. */
export function chain(reach: TestReach, file: string, max = 5): string {
  const parts = [file]; let cur: string | null | undefined = reach.files.get(file);
  while (cur && parts.length < max) { parts.push(cur); cur = reach.files.get(cur); }
  if (cur) parts.push('…');
  return parts.join(' ← ');
}

/** What the import / path graph says about a change. */
export interface ImpactResult {
  analyzer: string;
  /** test (repo-relative) ⇒ reasons */
  impacted: Map<string, string[]>;
  /** Changed files the graph reached (so they are mapped). */
  reached: Set<string>;
  /** Changed files that force the full scope, with why. */
  global: { file: string; why: string }[];
  /** Tests that always run because their area is not fully known. */
  broad: Map<string, string[]>;
}

/** Why changed file `c` touches test `t`, or null. */
function reasonFor(t: string, r: TestReach, c: string): string | null {
  if (r.files.has(c)) return c === t ? 'changed' : `import: ${chain(r, c)}`;
  for (const [d, from] of r.dirs) if (d === '' || c.startsWith(`${d}/`)) return `reads ${d || '<repo root>'}/ (${from})`;
  return null;
}

/**
 * Which tests a change touches through the code. Global changes are reported, not decided here: the caller falls back to full.
 * @bizcity-role TST
 * @bizcity-use Khi cần biết tệp test nào chạm tới tệp nguồn đã đổi (test impact analysis) mà không khai tay bản đồ nguồn ↔ test.
 */
export function impactOf(reach: Map<string, TestReach>, changed: string[]): ImpactResult {
  const impacted = new Map<string, string[]>();
  const reached = new Set<string>();
  const broad = new Map<string, string[]>();
  const add = (t: string, why: string): void => { const r = impacted.get(t) ?? []; if (!r.includes(why) && r.length < 5) r.push(why); impacted.set(t, r); };
  for (const [t, r] of reach) {
    if (r.broad.length) { broad.set(t, r.broad); add(t, `broad: ${r.broad[0]}`); }
    for (const c of changed) {
      const why = reasonFor(t, r, c);
      if (why) { reached.add(c); add(t, why); }
    }
  }
  const global = changed.flatMap((f) => { const g = GLOBAL_RULES.find((x) => x.test(f)); return g ? [{ file: f, why: g.why }] : []; });
  return { analyzer: IMPACT_ANALYZER, impacted, reached, global, broad };
}

// [2026-12-19 07:31 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a — vân tay vùng ảnh hưởng của một mẻ: băm (đường dẫn, nội dung) của mọi tệp mẻ tới được.
//   Không biết hết vùng (broad, cạnh thư mục mà không có cây git) ⇒ null: lượt đó không bao giờ được dùng lại (ATM-6b).
/** Source digest of a batch, or why there is none. */
export type AreaDigest = { digest: string } | { digest: null; why: string };

/**
 * Digest of every repository file the given tests reach (imports, path literals, directories) and of every global file
 * (GLOBAL_RULES: a change there makes the impact plan run everything), with the analyzer version, so the same area on two machines gives the same value and any change inside it gives another.
 * `hashOf` returns a content hash of a repo-relative file (memoize it across batches).
 * @bizcity-role TST
 * @bizcity-use Khi cần vân tay mã nguồn mà một nhóm tệp test phụ thuộc vào, để biết kết quả cũ còn dùng lại được không (test evidence reuse).
 */
export function areaDigest(reaches: TestReach[], tree: Tree | null, hashOf: (rel: string) => string): AreaDigest {
  const broad = reaches.find((r) => r.broad.length);
  if (broad) return { digest: null, why: `broad: ${broad.broad[0]}` };
  const files = new Set(reaches.flatMap((r) => [...r.files.keys()]));
  const dirs = new Set(reaches.flatMap((r) => [...r.dirs.keys()]));
  // [2026-12-19 09:07 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — tệp toàn cục (package.json, tsconfig, SQL, bộ chạy) vào mọi vân tay: 4a coi đổi chúng là chạy đủ, nên dùng lại cũng phải thấy
  if (!tree) return { digest: null, why: 'the repository tree is unknown (not a git repository)' };
  for (const f of globalFiles(tree)) files.add(f);
  for (const f of tree.files) if ([...dirs].some((d) => d === '' || f.startsWith(`${d}/`))) files.add(f);
  const lines = [...files].sort().map((f) => `${f}\n${hashOf(f)}`);
  return { digest: sha256Hex([IMPACT_ANALYZER, ...lines].join('\n')) };
}

const globals = new WeakMap<Tree, string[]>();
function globalFiles(tree: Tree): string[] {
  const known = globals.get(tree) ?? [...tree.files].filter((f) => GLOBAL_RULES.some((g) => g.test(f)));
  globals.set(tree, known);
  return known;
}

const sha256Hex = (text: string): string => `sha256:${createHash('sha256').update(text).digest('hex')}`;

/**
 * Git's own content ids of tracked files that are unchanged in the working tree (`git ls-files -s` minus `-m`,
 * conflicts left out). Git already hashed them, on normalized content, so the same commit gives the same ids on
 * Windows and Linux. Not a git repository ⇒ null.
 * @bizcity-role TST
 */
export function readBlobIds(repoRoot: string): Map<string, string> | null {
  // [2026-12-19 07:39 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a — test đọc gốc repo kéo theo băm cả repo (30–60 MB); git đã băm sẵn tệp chưa sửa
  const git = (args: string[]) => spawnSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const staged = git(['ls-files', '-s', '-z']);
  const dirty = git(['ls-files', '-m', '-z']);
  if (staged.status !== 0 || dirty.status !== 0) return null;
  const changed = new Set(dirty.stdout.split('\0').filter(Boolean));
  const out = new Map<string, string>();
  for (const line of staged.stdout.split('\0')) {
    const m = /^\d+ ([0-9a-f]+) 0\t(.+)$/.exec(line);
    if (m && !changed.has(m[2]!)) out.set(m[2]!, `git:${m[1]}`);
  }
  return out;
}

/**
 * Content hash of repo files, read once each: git's id when `blobs` knows the file unchanged, else sha256 of the
 * bytes; a missing file hashes to a fixed marker (a deleted file changes the area).
 * @bizcity-role TST
 */
export function fileHasher(repoRoot: string, blobs: Map<string, string> | null = null): (rel: string) => string {
  const memo = new Map<string, string>();
  return (rel) => {
    let h = memo.get(rel) ?? blobs?.get(rel);
    if (h === undefined) {
      try { h = `sha256:${createHash('sha256').update(readFileSync(path.join(repoRoot, rel))).digest('hex')}`; } catch { h = 'missing'; }
      memo.set(rel, h);
    }
    return h;
  };
}
