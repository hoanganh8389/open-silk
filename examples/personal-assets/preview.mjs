// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — MOCKUP adapter: the same `Call` contract web-shell uses (action id ⇒ action output), answered IN MEMORY from fixtures.
/**
 * Why: the mockup must be clickable (list, search, filter, form, validation, detail, archive) and must be drawn by the SAME renderer and the SAME
 * screen metadata as the running app, so approving the mockup approves what will be built. It must never touch a database.
 *
 *   const call = await createPreviewCall({ entity: Asset, fixtures: rows });
 *   await call('core.meta.screens', { key: 'personal.asset' });   // real core handler, viewer = allow-all
 *   await call('personal.asset.create', { … });                    // validated by the entity's own zod schema, stored in this process only
 *
 * Rules:
 *   - No import of the database client: this file and what it imports never open a connection (the test checks with DATABASE_URL unset).
 *   - Validation = `entity.schemas.create / patch` (the schemas the real actions use), errors in the core's VALIDATION_ERROR shape.
 *   - List = core `parseListQuery` + a small evaluator (q, eq, ne, in, nin, gt, gte, lt, lte, between, null, prefix; sort; offset cursor; count; sums).
 *     Uniqueness, references, RLS and permissions are NOT simulated: the mockup shows screens and flows, it proves no business rule (spec §2.2).
 *   - Unknown action ⇒ NOT_FOUND, same as the HTTP client; nothing is guessed.
 */
import { core } from './core.mjs'; // TPL-5: the core is located by core.mjs
const { parseListQuery } = await import(core('platform/dist/core/list-query.js'));
const { screensMetaAction, menuMetaAction } = await import(core('platform/dist/entity/screen.js'));

const fail = (code, message, details) => Object.assign(new Error(message), { code, ...(details ? { details } : {}), status: code === 'NOT_FOUND' ? 404 : 400 });
const allow = { can: () => true };

export async function createPreviewCall({ entity, fixtures = [], now = () => new Date() }) {
  const F = entity.fields;
  const names = Object.keys(F);
  const numeric = (n) => F[n]?.kind === 'money' || F[n]?.kind === 'number';
  const searchable = names.filter((n) => F[n].search);
  const rows = [];
  let seq = 0;
  const out = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, numeric(k) && v !== null && v !== undefined ? Number(v) : v]));
  const zodFail = (e) => fail('VALIDATION_ERROR', e.issues?.[0]?.message ?? 'Dữ liệu không hợp lệ', { issues: (e.issues ?? []).map((i) => ({ path: i.path, message: i.message })) });
  const insert = (v) => { const r = { id: String(++seq), ...v, archived_at: null, updated_at: now().toISOString() }; rows.push(r); return r; };
  for (const f of fixtures) insert(entity.schemas.create.parse(f));
  const find = (id) => rows.find((r) => r.id === String(id)) ?? (() => { throw fail('NOT_FOUND', `Không tìm thấy ${entity.label.toLowerCase()} ${id}`); })();

  const cmp = (a, b) => (a === b ? 0 : a === null || a === undefined ? 1 : b === null || b === undefined ? -1 : a < b ? -1 : 1);
  const val = (n, x) => (numeric(n) ? Number(x) : x);
  const test = (r, { field, op, value }) => {
    const v = r[field];
    const x = Array.isArray(value) ? value.map((y) => val(field, y)) : val(field, value);
    switch (op) {
      case 'eq': return v === x || String(v) === String(x);
      case 'ne': return String(v) !== String(x);
      case 'in': return x.map(String).includes(String(v));
      case 'nin': return !x.map(String).includes(String(v));
      case 'gt': return v !== null && val(field, v) > x;
      case 'gte': return v !== null && val(field, v) >= x;
      case 'lt': return v !== null && val(field, v) < x;
      case 'lte': return v !== null && val(field, v) <= x;
      case 'between': return v !== null && val(field, v) >= x[0] && val(field, v) <= x[1];
      case 'null': return (value === true || value === 'true') ? v === null || v === undefined : v !== null && v !== undefined;
      case 'prefix': return String(v ?? '').toLowerCase().startsWith(String(x).toLowerCase());
      case 'like': return String(v ?? '').toLowerCase().includes(String(x).toLowerCase());
      default: throw fail('VALIDATION_ERROR', `Bản xem thử chưa hỗ trợ phép lọc ${op}`, { field });
    }
  };

  const handlers = {
    'core.meta.menu': (i) => menuMetaAction.handler(allow, i),
    'core.meta.screens': (i) => screensMetaAction.handler(allow, i),
    [`${entity.key}.list`]: (input) => {
      const strIn = Object.fromEntries(Object.entries(input ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)]));
      const q = parseListQuery(strIn);
      let hit = rows.filter((r) => (q.filters ?? []).every((f) => test(r, f)));
      if (q.q) { const s = q.q.toLowerCase(); hit = hit.filter((r) => searchable.some((n) => String(r[n] ?? '').toLowerCase().includes(s))); }
      const sort = q.sort?.length ? q.sort : [{ field: entity.defaultSort ?? names[0], dir: 'asc' }];
      hit = [...hit].sort((a, b) => { for (const s of sort) { const c = cmp(val(s.field, a[s.field]), val(s.field, b[s.field])); if (c) return s.dir === 'desc' ? -c : c; } return Number(a.id) - Number(b.id); });
      const start = q.cursor ? Number(q.cursor) : 0;
      const limit = q.limit ?? 50;
      const page = hit.slice(start, start + limit);
      const meta = { nextCursor: start + limit < hit.length ? String(start + limit) : null, preview: true };
      if (q.count === 'exact') meta.total = hit.length;
      if (q.sums) meta.sums = Object.fromEntries(names.filter((n) => F[n].sum).map((n) => [n, hit.reduce((t, r) => t + BigInt(String(r[n] ?? 0)), 0n)]).map(([n, t]) => [n, Number(t)]));
      return { data: page.map(out), meta };
    },
    [`${entity.key}.export`]: () => { throw fail('PREVIEW_ONLY', 'Bản xem thử không xuất tệp — xuất có ở app chạy thật'); },
    [`${entity.key}.get`]: ({ id }) => out(find(id)),
    [`${entity.key}.activities`]: ({ id }) => { find(id); return { activities: [] }; },
    [`${entity.key}.note`]: () => { throw fail('PREVIEW_ONLY', 'Bản xem thử không lưu ghi chú — ghi chú có ở app chạy thật'); },
    [`${entity.key}.create`]: (input) => {
      const p = entity.schemas.create.safeParse(input);
      if (!p.success) throw zodFail(p.error);
      return out(insert(p.data));
    },
    [`${entity.key}.update`]: (input) => {
      const p = entity.schemas.patch.safeParse(input);
      if (!p.success) throw zodFail(p.error);
      const { id, ...v } = p.data;
      const r = find(id);
      if (r.archived_at) throw fail('CONFLICT', `${entity.label} đã lưu trữ: khôi phục trước khi sửa`);
      Object.assign(r, v, { updated_at: now().toISOString() });
      return out(r);
    },
    [`${entity.key}.archive`]: ({ id, restore = false }) => { const r = find(id); r.archived_at = restore ? null : now().toISOString(); return out(r); },
  };
  return async (id, input) => {
    const h = handlers[id];
    if (!h) throw fail('NOT_FOUND', `Action "${id}" không có trong bản xem thử`);
    return h(input ?? {});
  };
}
