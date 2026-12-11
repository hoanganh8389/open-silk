// @bizcity-layer P core
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 10:55 PM Johnny Chu - Chu Hoàng Anh] S003-2 — tuỳ chọn cá nhân (≈ wp_usermeta) ở lõi: sổ khoá + kiểm kiểu + ctx.userMeta + action core.me.meta.*.
//   registerUserMetaKeys(app, defs)   khoá dạng `<app>.<…>` (lõi: `bizcity.<…>`), kiểu theo UserMetaKeyDef của authz manifest; khai trùng khoá ⇒ lỗi lúc nạp
//   ctx.userMeta                      đọc / ghi tuỳ chọn của CHÍNH người đang gọi (người dùng); khoá API / công khai ⇒ UNAUTHORIZED
//   Giá trị ≤ 16 KB, kiểm theo kiểu; khoá chưa đăng ký ⇒ VALIDATION. Không chứa tiền / quyền / bí mật (R-DATA-2) — chỉ tuỳ chọn hiển thị.
import type { Db } from '../db/client.js';
import type { UserMetaKeyDef } from './authz-manifest.js';
import { Errors } from './errors.js';

/**
 * Pattern for a per-user meta key: dotted lowercase segments (at least two), optionally prefixed `bizcity.`.
 * @bizcity-role GRD
 */
export const USER_META_KEY_RE = /^(bizcity\.)?[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
/**
 * Maximum JSON size of one per-user meta value: 16,384 bytes.
 * @bizcity-role GRD
 */
export const USER_META_MAX_BYTES = 16_384;
type Registered = UserMetaKeyDef & { app: string; values?: readonly string[] };
const keys = new Map<string, Registered>();

/**
 * Khai các khoá tuỳ chọn cá nhân của một app. `values` (tuỳ chọn) cho kiểu enum.
 * @bizcity-role DAT RNT
 */
export function registerUserMetaKeys(app: string, defs: readonly (UserMetaKeyDef & { values?: readonly string[] })[]): void {
  const bad: string[] = [];
  for (const d of defs) {
    if (!USER_META_KEY_RE.test(d.key)) bad.push(`khoá "${d.key}" sai khuôn`);
    else if (!d.key.startsWith(`${app}.`) && !(app === 'bizcity' && d.key.startsWith('bizcity.'))) bad.push(`khoá "${d.key}" phải bắt đầu bằng "${app}."`);
    if (d.type === 'enum' && d.values !== undefined && !d.values.length) bad.push(`khoá "${d.key}": enum cần values`);
    const cur = keys.get(d.key);
    if (cur && cur.app !== app) bad.push(`khoá "${d.key}" đã do app ${cur.app} khai`);
  }
  if (bad.length) throw new Error(`registerUserMetaKeys ${app}: ${bad.join('; ')}`);
  for (const d of defs) keys.set(d.key, { ...d, app });
}
// [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 (1) — khoá lõi cho bộ lọc đã lưu theo người: mọi app có ngay (web-shell ListScreen viewsKey="bizcity.list.saved_views";
//   giá trị là bản đồ theo mã màn — saved-views-model.ts). App không phải tự khai.
/**
 * Core per-user meta key `bizcity.list.saved_views` storing saved list filters per screen.
 * @bizcity-role DAT UIX
 */
export const SAVED_VIEWS_KEY = 'bizcity.list.saved_views';
keys.set(SAVED_VIEWS_KEY, { key: SAVED_VIEWS_KEY, label: 'Bộ lọc đã lưu', type: 'json', app: 'bizcity' });
// [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — Q-N-1: cách ghép cột đã dùng, theo người + thực thể: { "<entity>": { "<trường>": "<tiêu đề>" } }.
//   Lõi ghi khi một lần nhập chạy ngay ghi xong hoặc khi bắt đầu nhập nền (entity/entity.ts · entity/import-jobs.ts); màn đọc bằng core.me.meta.list (prefix bizcity.import) để ghép sẵn.
/**
 * Core per-user meta key `bizcity.import.mappings` storing the column mapping last used per import entity.
 * @bizcity-role DAT UIX
 */
export const IMPORT_MAPPINGS_KEY = 'bizcity.import.mappings';
keys.set(IMPORT_MAPPINGS_KEY, { key: IMPORT_MAPPINGS_KEY, label: 'Cách ghép cột khi nhập', type: 'json', app: 'bizcity' });
/**
 * Return the registered definition of a per-user meta key, or `undefined`.
 * @bizcity-role DAT
 */
export const userMetaKeyOf = (key: string): Registered | undefined => keys.get(key);
/**
 * Return all registered per-user meta keys (with owning app) sorted by key.
 * @bizcity-role DAT
 */
export const listUserMetaKeys = (): Registered[] => [...keys.values()].sort((a, b) => a.key.localeCompare(b.key));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * Kiểm giá trị theo kiểu của khoá — trả câu lỗi tiếng Việt, hoặc null khi đúng.
 * @bizcity-role GRD
 */
export function checkUserMetaValue(def: Pick<Registered, 'key' | 'label' | 'type' | 'values'>, v: unknown): string | null {
  const s = JSON.stringify(v);
  if (s === undefined) return `${def.label}: thiếu giá trị`;
  if (Buffer.byteLength(s, 'utf8') > USER_META_MAX_BYTES) return `${def.label}: quá ${USER_META_MAX_BYTES} byte`;
  switch (def.type) {
    case 'string': return typeof v === 'string' && v.length <= 500 && !/[\r\n]/.test(v) ? null : `${def.label}: cần chuỗi một dòng ≤ 500 ký tự`;
    case 'text': return typeof v === 'string' ? null : `${def.label}: cần chuỗi`;
    case 'int': return Number.isSafeInteger(v) ? null : `${def.label}: cần số nguyên`;
    case 'bool': return typeof v === 'boolean' ? null : `${def.label}: cần true / false`;
    case 'date': return typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v) ? null : `${def.label}: cần ngày YYYY-MM-DD`;
    case 'enum': return typeof v === 'string' && (!def.values || def.values.includes(v)) ? null : `${def.label}: phải là một trong ${(def.values ?? []).join(', ')}`;
    case 'string[]': return Array.isArray(v) && v.length <= 200 && v.every((x) => typeof x === 'string' && x.length <= 500) ? null : `${def.label}: cần danh sách chuỗi (≤ 200 mục, mỗi mục ≤ 500 ký tự)`;
    case 'json': return v !== null && typeof v === 'object' ? null : `${def.label}: cần đối tượng / mảng JSON`;
  }
  return `${def.label}: kiểu ${String(def.type)} lạ`;
}

/**
 * Per-user preference store of the calling user: `get`, `list` by prefix, `set` and `delete` of registered meta keys.
 * @bizcity-role CTR DAT
 */
export interface UserMetaApi {
  get(key: string): Promise<unknown | undefined>;
  /** Mọi khoá của người này (lọc theo tiền tố nếu có). */
  list(prefix?: string): Promise<Record<string, unknown>>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
}

const known = (key: string): Registered => {
  const d = keys.get(key);
  if (!d) throw Errors.validation(`Khoá tuỳ chọn "${key}" chưa đăng ký (registerUserMetaKeys)`, { field: 'key' });
  return d;
};

/**
 * Tuỳ chọn của CHÍNH người gọi. `actor` dạng `user:<id>`; khác ⇒ mọi lời gọi ném UNAUTHORIZED.
 * @bizcity-role DAT GRD
 */
export function userMetaFor(tx: Db, tenantId: string, actor: string): UserMetaApi {
  const m = /^user:(\d{1,19})$/.exec(actor);
  const uid = () => { if (!m) throw Errors.unauthorized('Tuỳ chọn cá nhân chỉ dành cho người dùng đã đăng nhập'); return m[1]!; };
  const base = () => tx.selectFrom('user_meta_values').where('tenant_id', '=', tenantId).where('user_id', '=', uid());
  return {
    async get(key) { known(key); return (await base().select('value').where('key', '=', key).executeTakeFirst())?.value; },
    async list(prefix) {
      let q = base().select(['key', 'value']);
      if (prefix) { if (!/^[a-z][a-z0-9_.]{0,120}$/.test(prefix)) throw Errors.validation('tiền tố khoá sai khuôn', { field: 'prefix' }); q = q.where('key', 'like', `${prefix.replace(/_/g, '\\_')}%`); }
      return Object.fromEntries(((await q.orderBy('key').execute()) as { key: string; value: unknown }[]).filter((r) => keys.has(r.key)).map((r) => [r.key, r.value]));
    },
    async set(key, value) {
      const d = known(key);
      const err = checkUserMetaValue(d, value);
      if (err) throw Errors.validation(err, { field: 'value' });
      const v = { value: JSON.stringify(value), updated_at: new Date().toISOString(), updated_by: actor };
      await tx.insertInto('user_meta_values').values({ tenant_id: tenantId, user_id: uid(), key, ...v })
        .onConflict((oc) => oc.columns(['tenant_id', 'user_id', 'key']).doUpdateSet(v)).execute();
    },
    async delete(key) {
      known(key);
      const r = await tx.deleteFrom('user_meta_values').where('tenant_id', '=', tenantId).where('user_id', '=', uid()).where('key', '=', key).executeTakeFirst();
      return Number(r.numDeletedRows) > 0;
    },
  };
}

// [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — Q-N-1: nhớ cách ghép cột (chỉ phần người dùng ghép tay, `""` = bỏ trường) theo thực thể.
//   Không có ghép tay ⇒ giữ bản cũ. Quá 16 KB ⇒ chỉ giữ thực thể vừa nhập (bỏ các thực thể khác, không làm hỏng lần nhập).
/**
 * Ghi cách ghép cột của người gọi cho thực thể `entityKey` vào bizcity.import.mappings.
 * @bizcity-role DAT
 */
export async function rememberImportMapping(me: UserMetaApi, entityKey: string, mapping: Record<string, string> | undefined): Promise<void> {
  if (!mapping || !Object.keys(mapping).length) return;
  const cur = await me.get(IMPORT_MAPPINGS_KEY);
  const base = cur && typeof cur === 'object' && !Array.isArray(cur) ? cur as Record<string, unknown> : {};
  const next: Record<string, unknown> = { ...base, [entityKey]: mapping };
  await me.set(IMPORT_MAPPINGS_KEY, Buffer.byteLength(JSON.stringify(next), 'utf8') > USER_META_MAX_BYTES ? { [entityKey]: mapping } : next);
}

