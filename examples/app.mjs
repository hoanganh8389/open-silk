// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-30 08:35 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-62 — khung app của hai app mẫu tách khỏi server.mjs để test gọi QUA HTTP thật (Fastify inject),
//   không chỉ runAction: migration (lõi + app, thứ tự theo tên — L-06), đơn vị, khoá dùng thử, authPlugin, mountActions, bảng tuyến.
/**
 *   const { app, routes, key } = await buildViDuApp();   // DATABASE_URL phải đặt TRƯỚC khi nạp tệp này (lõi đọc lúc nạp)
 *   await app.inject({ method: 'GET', url: '/api/v1/meta/menu', headers: { 'x-api-key': key } });
 */
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// L-07: tệp lõi ghi ra (nhật ký, đính kèm, bằng chứng niêm phong) vào DATA_DIR, mặc định ./data ⇒ ra thư mục tạm, không vào cây git
process.env.DATA_DIR ??= path.join(tmpdir(), 'opensilk-vi-du');
const here = path.dirname(fileURLToPath(import.meta.url));
const P = (f) => new URL(`../packages/platform/dist/${f}`, import.meta.url).href;
const { Fastify, serializerCompiler, validatorCompiler } = await import('./_deps.mjs');
const { runMigrations } = await import(P('db/migrate.js'));
const { PLATFORM_MIGRATIONS_DIR } = await import(P('db/paths.js'));
const { db } = await import(P('db/client.js'));
const { registerRequestContext } = await import(P('core/request-context.js'));
const { registerErrorHandler } = await import(P('core/http.js'));
const { authPlugin, registerApiKeyResolver, rolePermissions } = await import(P('core/auth.js'));
const { mountActions } = await import(P('core/actions.js'));
const { aboutMetaAction } = await import(P('core/about.js'));
const { screensMetaAction, menuMetaAction } = await import(P('entity/screen.js'));
// [2026-11-30 10:23 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-33 — danh mục nhân viên (đích tham chiếu) nạp TRƯỚC sổ tài sản (field.ref cần thực thể đích)
const { NhanVien } = await import('./nhan-vien/module.mjs');
const { TaiSan } = await import('./so-tai-san/module.mjs');
const { DonNghi, duyetDonNghi } = await import('./don-xin-nghi/module.mjs');
// [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — "app kế toán mẫu" mở rộng Tài sản (nạp SAU sổ tài sản: extendEntity cần thực thể đích)
const { KT_ACTIONS } = await import('./ke-toan-mau/module.mjs');

// [2026-12-02 06:44 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — bộ lọc đã lưu theo người: app khai MỘT khoá tuỳ chọn cá nhân kiểu json + gắn core.me.meta.*; trang truyền VIEWS_KEY cho web-shell
const { registerUserMetaKeys } = await import(P('core/user-meta.js'));
const { USER_META_ACTIONS } = await import(P('core/user-meta-actions.js'));
export const VIEWS_KEY = 'vidu.bo_loc';
// [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 — cột ẩn của danh sách theo người (trang truyền columnsKey)
export const COLUMNS_KEY = 'vidu.cot_an';
registerUserMetaKeys('vidu', [{ key: VIEWS_KEY, label: 'Bộ lọc đã lưu', type: 'json' }, { key: COLUMNS_KEY, label: 'Cột ẩn của danh sách', type: 'json' }]);

// [2026-12-04 10:25 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 — nhập nền (n7): việc của lõi + action core.imports.* (theo dõi / huỷ / ghi / tải lỗi)
const { IMPORT_ACTIONS, IMPORT_JOBS } = await import(P('entity/import-jobs.js'));
const { registerJobs } = await import(P('core/jobs.js'));
registerJobs(IMPORT_JOBS);
// [2026-12-04 07:19 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 đợt 2 — chuông thông báo của khung (core.notify.mine / .read): việc nhập nền báo chuông với /imports/<id>
const { notifyMineAction, notifyReadAction } = await import(P('core/notify-rules.js'));

// [2026-12-10 12:04 AM Johnny Chu - Chu Hoàng Anh] S003-9 — "Việc của tôi": gắn core.task.* của lõi (giao / xong / của tôi / trên bản ghi)
const { taskCreateAction, taskCompleteAction, myTasksAction, refTasksAction } = await import(P('entity/collab.js'));
export const ACTIONS = [...Object.values(NhanVien.actions), ...Object.values(TaiSan.actions), ...Object.values(DonNghi.actions), duyetDonNghi, screensMetaAction, menuMetaAction, aboutMetaAction, ...USER_META_ACTIONS, ...KT_ACTIONS, ...IMPORT_ACTIONS, notifyMineAction, notifyReadAction, taskCreateAction, taskCompleteAction, myTasksAction, refTasksAction];

// [2026-12-01 05:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — `extraActions`: test gắn thêm action của lõi (vd AUTHORITY_ACTIONS) đúng như app thật, không sửa ACTIONS của mẫu
// [2026-12-02 02:18 PM Johnny Chu - Chu Hoàng Anh] S006-I5-2 / S007-I-4 — Bàn soi trên app mẫu (chỗ thử chung của lane I, chủ chốt Q-L-2): INSPECTOR=dev | sampled ⇒ bật tracing + gắn INSPECTOR_ACTIONS.
//   `inspector` mặc định theo biến môi trường; env.ts đã cấm INSPECTOR=dev ở NODE_ENV=production. Tắt ⇒ không gắn gì (thanh không hiện).
const { env } = await import(P('config/env.js'));
// [2026-12-02 02:35 PM Johnny Chu - Chu Hoàng Anh] S007-I-4 — `faults`: action bơm lỗi (examples/ban-soi-thu) + khoá "chỉ xem"; CHỈ khi Bàn soi bật ở chế độ dev (không bao giờ ở sampled / bản thật)
// [2026-12-02 08:07 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 — `ketNoi`: gắn Kết nối + Chủ dữ liệu (action hộp thư / chủ dữ liệu, trục + bản cài THỬ). Mặc định chỉ máy chạy thử
//   (VI_DU_DEV=1) — test tự gắn action của lõi qua extraActions nên không bật (gắn hai lần ⇒ trùng route).
// [2026-12-02 11:57 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G5 — `caiDat`: gắn SETTINGS_ACTIONS của lõi cho màn "Cài đặt chung" (f9); nạp i18n + shared-views để khoá lõi có valueType
//   được khai. Mặc định chỉ máy chạy thử (test tự gắn qua extraActions).
export async function buildViDuApp({ log = () => {}, tenantCode = 'vi-du', extraActions = [], inspector = env.INSPECTOR === 'dev' || env.INSPECTOR === 'sampled', faults = inspector && env.INSPECTOR === 'dev', ketNoi = process.env.VI_DU_DEV === '1', caiDat = process.env.VI_DU_DEV === '1', boLocChung = true } = {}) {
  const soi = [];
  // [2026-12-03 07:20 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 — `boLocChung`: gắn core.views.shared.* (bộ lọc dùng chung theo đơn vị) để menu ★ Bộ lọc có phần "Dùng chung"; mặc định bật
  if (boLocChung) soi.push(...(await import(P('core/shared-views.js'))).SHARED_VIEWS_ACTIONS);
  const kn = ketNoi ? await import('./ket-noi-mau/module.mjs') : null;
  if (kn) soi.push(...kn.KET_NOI_ACTIONS);
  if (caiDat) {
    await import(P('core/i18n.js')); await import(P('core/shared-views.js'));
    // [2026-12-03 12:25 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — một khoá lớp A THỬ để thấy luồng lớp A (lý do + căn cứ + gõ lại mã khoá) trên máy chạy thử; chỉ khai một lần mỗi tiến trình
    const S = await import(P('core/settings.js'));
    if (!S.settingsRegistry().has('bizcity.vidu_thu.thang_bat_dau')) S.registerCoreSetting({ key: 'bizcity.vidu_thu.thang_bat_dau', owner: 'core', scopes: ['tenant'], storage: 'setting_values',
      default: '1', class: 'A', permission: 'settings:write', valueType: 'integer[1..12]', label: 'Tháng bắt đầu năm tài chính (thử)', usedBy: [{ kind: 'module', ref: 'vidu.bao-cao-nam' }] });
    soi.push(...(await import(P('core/settings-actions.js'))).SETTINGS_ACTIONS);
  }
  if (inspector) {
    const { initTracing } = await import(P('core/tracing.js'));
    const ins = await import(P('inspect/collector.js'));
    const { INSPECTOR_ACTIONS } = await import(P('inspect/actions.js'));
    initTracing();
    if (!ins.inspectorEnabled()) ins.enableInspector({ duplicateMin: env.INSPECTOR_DUP_MIN });
    soi.push(...INSPECTOR_ACTIONS);
    if (faults) soi.push(...(await import('./ban-soi-thu/module.mjs')).BOM_LOI_ACTIONS);
  }
  const mounted = [...ACTIONS, ...extraActions, ...soi];
  // 1. Lược đồ: lõi rồi tới bảng của từng app mẫu (số 9xxx — sau dải của lõi, L-06)
  await runMigrations(log, { sources: [
    { name: 'core', dir: PLATFORM_MIGRATIONS_DIR },
    { name: 'vidu-tai-san', dir: path.join(here, 'so-tai-san', 'migrations') },
    { name: 'vidu-don-nghi', dir: path.join(here, 'don-xin-nghi', 'migrations') },
    { name: 'vidu-nhan-vien', dir: path.join(here, 'nhan-vien', 'migrations') },
  ] });
  const t = await db.selectFrom('tenants').select('id').where('code', '=', tenantCode).executeTakeFirst()
    ?? await db.insertInto('tenants').values({ id: Number((await db.selectFrom('tenants').select(db.fn.max('id').as('m')).executeTakeFirst())?.m ?? 0) + 1, code: tenantCode, name: 'Công ty ví dụ' }).returning('id').executeTakeFirstOrThrow();
  const tenantId = String(t.id);
  // [2026-12-02 06:45 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — người dùng thử CÓ THẬT trong bảng users (tuỳ chọn cá nhân user_meta_values có khoá ngoại tới users;
  //   trước: khoá dùng thử xưng "user:1" không có bản ghi ⇒ lưu bộ lọc lỗi DB_REFERENCE_MISSING). password_hash 'x' không phải băm hợp lệ ⇒ không đăng nhập bằng mật khẩu được.
  const nguoiThu = async (email, ten, role) => (await db.selectFrom('users').select('id').where('tenant_id', '=', t.id).where('email', '=', email).executeTakeFirst())
    ?? await db.insertInto('users').values({ tenant_id: t.id, email, full_name: ten, password_hash: 'x', role, is_active: true }).returning('id').executeTakeFirstOrThrow();
  const chu = await nguoiThu('chu-thu@vi-du.invalid', 'Chủ thử', 'owner');
  if (kn) await kn.seedKetNoi(db, t.id);

  // 2. Khoá dùng thử: vai owner THẬT (rolePermissions — L-10), sinh mỗi lần dựng
  const key = `vidu_${randomBytes(18).toString('hex')}`;
  registerApiKeyResolver({ prefix: 'vidu_', async resolve(_req, k) {
    if (k !== key) return null;
    return { tenantId, actor: `user:${chu.id}`, actorName: 'Chủ thử', kind: 'user', role: 'owner', permissions: rolePermissions('owner') };
  } });

  // [2026-12-02 02:35 PM Johnny Chu - Chu Hoàng Anh] S007-I-4 — khoá "chỉ xem" (documents:read) để bơm lỗi từ chối quyền; chỉ khi có bơm lỗi
  const viewerKey = inspector && faults ? `vxem_${randomBytes(18).toString('hex')}` : null;
  const xem = viewerKey ? await nguoiThu('xem-thu@vi-du.invalid', 'Người xem thử', 'viewer') : null;
  if (viewerKey) registerApiKeyResolver({ prefix: 'vxem_', async resolve(_req, k) {
    if (k !== viewerKey) return null;
    return { tenantId, actor: `user:${xem.id}`, actorName: 'Người xem thử', kind: 'user', role: 'viewer', permissions: new Set(['documents:read']) };
  } });

  // 3. Khung lõi + action của hai app
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler); // L-05: mountActions dùng schema zod
  app.setSerializerCompiler(serializerCompiler);
  registerRequestContext(app);
  registerErrorHandler(app);
  await app.register(authPlugin);
  // [2026-12-01 12:15 AM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-01 — lõi đã đọc phiên trên route công khai ⇒ bỏ đường vòng, gắn đúng như lõi tự gắn
  mountActions(app, mounted);
  // [2026-12-02 08:08 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 — máy chạy thử: bộ gửi tới bản cài liên kết theo nhịp; đóng app ⇒ dừng
  if (kn) { const stop = kn.startDispatch(); app.addHook('onClose', async () => stop()); }
  // bảng tuyến cho action-client của web-shell: mã ⇒ method + đường dẫn (chỉ action đã gắn)
  const routes = Object.fromEntries(mounted.filter((a) => a.expose?.http).map((a) => [a.id, { method: a.expose.http.method, path: a.expose.http.path, write: a.effect === 'write' }]));
  app.get('/vi-du/tuyen', async () => routes);
  return { app, routes, key, viewerKey, tenantId, db };
}
