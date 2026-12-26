// @bizcity-layer P module-sdk
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 — RÚT LÊN LÕI từ open-ketoan packages/module-sdk @ 0237a4d (đường A, R-CORE-10 Lõi trước; S004-W3-2): đổi @ketoan/contracts → @bizcity/contracts;
//   defineModule mở rộng theo PHASE-005 · 50 (requires core / modules, entities, screens, settings, permissions, migrations, lifecycle) + planModules.
// [2026-11-02 12:45 AM Johnny Chu - Chu Hoàng Anh] PHASE-011 — @bizcity/module-sdk v0.1 (PHASES 3.1, ADR-0011 D6): mặt tiền chọn lọc của Platform + defineModule; không mở db / Kernel
/**
 * @bizcity/module-sdk — thứ DUY NHẤT một module Bizcity import từ Bizcity (API.md §1, ADR-0011 D6).
 *
 * Xuất lại CÓ CHỌN LỌC từ @bizcity/platform (không `export *`): khai action / subscriber, kiểu ngữ cảnh, lỗi chuẩn, zod, tiền.
 * Cố ý KHÔNG có (API.md §4): `db` / Kysely gốc, kiểu bảng, `writeAudit`, `requirePermission`, `ok`, `@opentelemetry/*`,
 * `postDocumentIn`, `ledgerService`, `eventStore`, `voucherService`. Module gọi sổ qua cổng của app (`ctx.port(LEDGER)`: nộp, đọc,
 * huỷ chứng từ — bí danh `ctx.ledger` đã xoá ở 0.8.0-beta.5), bằng chứng do runtime ghi.
 *
 * v0.1 (2026-11-02): `defineModule` kiểm khai báo khớp manifest; registry nạp module theo manifest + hash là PHASES 3.13.
 * `ctx.data.tx` vẫn là giao dịch Kysely đầy đủ (giới hạn theo schema mod_<key> ở PHASES 3.10 / ADR-0011 D4).
 */
import { DOC_REF_RE } from '@bizcity/contracts';
import type { AnyActionDef } from '@bizcity/platform/core/actions';
import type { SubscriberDef } from '@bizcity/platform/core/events';
import type { ModuleManifestLike } from './manifest.js';
import { extensionErrors, type ModuleExtension, type ModuleLifecycle, type ModuleMessages, type ModuleRequires } from './vong-doi.js';
import { moduleSecrets, screenErrors, secretsErrors } from './manifest.js';
import { defineSecretsReadAction, registerModuleSecrets } from '@bizcity/platform/core/secrets';
import { defineMessages, messageErrors } from '@bizcity/platform/core/i18n';

// ── Khai báo ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export { defineAction } from '@bizcity/platform/core/actions';
export type { ActionContext, ActionDef, AnyActionDef, ActionEffect, ActionIdempotency, ActionSideEffect } from '@bizcity/platform/core/actions';
export { defineSubscriber } from '@bizcity/platform/core/events';
// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — khai trục dữ liệu chủ: mã trục, tên gợi ý, entityType, tiền tố sự kiện, cách đọc bản ghi (màn Chủ dữ liệu bước 3)
export { defineAxis } from '@bizcity/platform/core/axes';
export type { AxisDef, AxisRecord, AxisPage } from '@bizcity/platform/core/axes';
// [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4 (G3): điểm móc của Core (masterdata.referenceCheck)
export { defineHook, HOOKS } from '@bizcity/platform/core/hooks';
export type { HookDef, HookContext, ReferenceCheckInput } from '@bizcity/platform/core/hooks';
export type { NotifyInput } from '@bizcity/platform/core/notify';
// [2026-11-29 06:36 PM Johnny Chu - Chu Hoàng Anh] S005-F7-3 — quy tắc thông báo khai báo (một subscriber mỗi kênh) + sổ bộ gửi kênh ngoài (email / zalo / webhook)
/** `subscribers: [...defineNotificationRule({ id, module, on, to, title, link, channels })]` — không viết mã gửi. */
export { defineNotificationRule, registerNotificationChannel, NOTIFY_CHANNELS } from '@bizcity/platform/core/notify-rules';
export type { NotificationRuleDef, NotifyChannel, ChannelSender, ChannelMessage } from '@bizcity/platform/core/notify-rules';
import type { HookDef } from '@bizcity/platform/core/hooks';
export type { SubscriberDef, SubscriberContext, EventEnvelope } from '@bizcity/platform/core/events';

// [2026-12-21 07:48 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — Workspace Framework (opensilk_workspace@1): a module declares its desk, data sources and duties; seats, scope, queue, signing and coverage stay in the core
/** Declare a desk template, a data source for its blocks, and a duty with its check. None of them grants a permission. */
export { defineDesk, defineWorkspaceSource, defineDuty, workspaceRegistry, WORKSPACE_ROSTER } from '@bizcity/platform/core/workspace/registry';
export type { DutyDef, WorkspaceProviderContext, WorkspaceRoster, WorkspaceSourceContext, WorkspaceSourceDef, WorkspaceSourceResult } from '@bizcity/platform/core/workspace/registry';
// [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024)
/** Business day of a place: the port through which the app gives time zone and cut-off, and the same rule for the module's own `business_date`. */
export { WORKSPACE_CALENDAR, placeDay, businessDayOf, businessDayStart } from '@bizcity/platform/core/workspace/calendar';
export type { BusinessDayRule, WorkspaceCalendar } from '@bizcity/platform/core/workspace/calendar';
/** Use a signed duty as a source of a wider one (region from stores). */
export { dutyAsSource, dutyRef } from '@bizcity/platform/entity/workspace-duty';
/** Filter for the module's own lists, searches and exports: only the places the person's seats reach. */
export { workspaceWhere } from '@bizcity/platform/core/workspace/bind';
export type { BoundSeat } from '@bizcity/platform/core/workspace/bind';
export { closingState, dutyKey, overallSourceState, WORKSPACE_CONTRACT, WORKSPACE_FIXTURES, WORKSPACE_REASONS, WORKSPACE_SEAT_HEADER } from '@bizcity/contracts';
export type { DeskTemplate, DeskTemplateInput, DutyCheckInput, DutyIdentity, DutyView, QueueItem, WorkspaceBlockResult, WorkspaceFigure, WorkspacePlace, WorkspaceReason, WorkspaceScope, WorkspaceSeat, WorkspaceSource } from '@bizcity/contracts';

// ── Lỗi chuẩn (bizcity_errors@1): module ném Errors.*, không tự đặt mã HTTP ────────────────────────────────────────────────
export { Errors, AppError } from '@bizcity/platform/core/errors';
// [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4 (G1): máy trạng thái khai báo (documents.workflow) cho chứng từ của module — tệp <loại>.workflow.yaml cạnh mã
/** Nạp `<loại>.workflow.yaml` (`loadWorkflow(new URL('./x.workflow.yaml', import.meta.url))`); `wf.plan(doc, transition, workflowActor(...))` quyết được chuyển không. */
export { loadWorkflow, parseWorkflow, Workflow, STATUS_GROUPS } from '@bizcity/platform/core/workflow';
export type { WorkflowDoc, WorkflowActor, WorkflowStep, StatusGroup } from '@bizcity/platform/core/workflow';
// [2026-12-25 10:39 PM Johnny Chu - Chu Hoàng Anh] I723 — module khai thực thể / màn / loại chứng từ chỉ cần import SDK (#723, open-kiot P1-11, SC-STD-7); chỉ re-export, không đổi hành vi
export { defineEntity, field } from '@bizcity/platform/entity/entity';
export type { EntityDef, EntityInput } from '@bizcity/platform/entity/entity';
export { defineScreen } from '@bizcity/platform/entity/screen';
export type { ScreenDef, ScreenInput } from '@bizcity/platform/entity/screen';
export { defineDocumentType } from '@bizcity/platform/core/document-spine';
export type { DocumentTypeDef } from '@bizcity/platform/core/document-spine';
/** Khai quyền cho từng thao tác chứng từ của một loại (đọc / tạo / huỷ / xuất). Có hiệu ứng: ghi vào sổ quyền lúc nạp module — gọi một lần cạnh `defineDocumentType`. */
export { registerDocumentType } from '@bizcity/platform/core/auth';
export type { DocumentOp } from '@bizcity/platform/core/auth';
export type { ErrorCode } from '@bizcity/contracts';
// [2026-12-10 12:12 AM Johnny Chu - Chu Hoàng Anh] DU-I5 / DU-I2 — Universal Item Framework qua mặt tiền SDK (module không import @bizcity/platform/core/*):
//   khai loại vật phẩm, cổng năng lực / chuyển, cổng ghi bước, sự kiện bước, Item Serial (định danh từng đơn vị, ADR-0017).
export { defineItemType, getItemType, listItemTypes, assertItemCapability, availableItemTransitions, itemTransition } from '@bizcity/platform/core/item-types';
export type { RegisteredItemType } from '@bizcity/platform/core/item-types';
// [2026-12-10 12:28 AM Johnny Chu - Chu Hoàng Anh] DU-I1 — nạp khai báo bizcity.item-lifecycle.json lúc khởi động (một bộ nạp ở lõi, không chép vào app)
export { loadItemTypes, loadItemTypesFile } from '@bizcity/platform/core/item-types';
export type { ItemLifecycleDeclaration } from '@bizcity/platform/core/item-types';
export { recordItemSteps, ITEM_STATE } from '@bizcity/platform/core/item-record';
export type { ItemStatePort, ItemStateQuery, ItemStepResult } from '@bizcity/platform/core/item-record';
export { registerItemStepEvent } from '@bizcity/platform/core/item-events';
export { itemSerials, recordSerialSteps, registerSerialsTx, assignSerialItemTx, serialsByIdTx, ITEM_MASTER } from '@bizcity/platform/core/item-serials'; // [2026-12-10 03:48 PM Johnny Chu - Chu Hoàng Anh] DU-I5b — thêm assignSerialItemTx, serialsByIdTx
export type { ItemMasterPort, RegisterOptions, RegisteredSerial, SerialStepEntry, SerialStepResult, AssignItemOptions, AssignedSerial } from '@bizcity/platform/core/item-serials';
export { validateUnitTracking, normalizeSerialNo, tracksUnits, ITEM_TRACKING_MODES } from '@bizcity/contracts';
export type { ItemSerial, ItemSerialLine, ItemTrackingMode, RegisterSerialInput, SerialSource, UnitTrackingIssue, ItemStepInput, ItemTypeDef } from '@bizcity/contracts';
// [2026-11-25 08:55 PM Võ Hoàng] FLOW — platform.secrets: kiểu ctx.secrets + khai secrets[] trong manifest (BIZCITY-SECRETS-v1 §3) — module không nhận hàm mã hoá / khoá (đóng góp)
export type { SecretsApi, SecretScope, SecretScopeType, SecretDecl, SecretInfo } from '@bizcity/platform/core/secrets';

// [2026-12-12 03:19 PM Johnny Chu - Chu Hoàng Anh] BAS-05 — hợp đồng chứng từ qua mặt tiền SDK (pilot PHASE-006 phát hiện 7, obs-0001): module không phải thêm @bizcity/contracts làm phụ thuộc thứ hai
export {
  saleDocumentSchema, saleReturnDocumentSchema, purchaseDocumentSchema, purchaseReturnDocumentSchema, transferDocumentSchema, stockAdjustmentDocumentSchema, cashTransferDocumentSchema, customerPaymentDocumentSchema, supplierPaymentDocumentSchema, manualJournalDocumentSchema, ingestDocumentSchema,
} from '@bizcity/contracts';
export type {
  IngestDocument, SaleDocument, SaleReturnDocument, PurchaseDocument, PurchaseReturnDocument, TransferDocument, StockAdjustmentDocument, CashTransferDocument, CustomerPaymentDocument, SupplierPaymentDocument, ManualJournalDocument, TradeDocument, StockDocument, CashDocument,
} from '@bizcity/contracts';

// ── Tiện ích thuần ────────────────────────────────────────────────────────────────────────────────────────────────────────
export { z } from 'zod';
// [2026-11-02 09:33 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W1: sql — câu SQL có tham số cho bảng của chính module (mod_<key>.*) trong ctx.data.module(tx => …); kiểu Database của Core không biết bảng module.
/** Câu SQL có tham số (`${giá trị}` thành tham số, không ghép chuỗi — R-SEC). Dùng trong ctx.data.module cho bảng mod_<key>.*. */
export { sql } from 'kysely';
/** Tiền numeric(18,2): cộng trừ bằng xu, không cộng số thực. */
export { toCents, fromCents, sumMoney, roundDong, moneyEquals } from '@bizcity/contracts';
// [2026-11-06 06:02 PM Johnny Chu - Chu Hoàng Anh] PHASE-030 — S030-19: làm tròn nửa xa số 0, chia dư lớn nhất, lịch đều kỳ cuối nhận dư (R-MONEY, PHASE-030 · 18).
export { roundMoney, allocate, schedule } from '@bizcity/contracts';
// [2026-11-29 10:47 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-8 / 11 — kiểm số thập phân + bất biến tiền truy được tới chứng từ / dòng (docs/R-MONEY.md §3b)
export { checkDecimal, decimalFromDb, MONEY_SCALE } from '@bizcity/contracts';
export { assertLinesTotal, assertBalanced, assertAllocation, docLink, registerDocumentLines } from '@bizcity/platform/core/money-invariants';
// [2026-11-29 11:37 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 §3b luật 3 — app khai nguồn dòng tiền để lõi đối soát chứng từ đã ghi
export type { DocumentLinesProvider } from '@bizcity/platform/core/money-invariants';
export type { DocTarget, MoneyLine, LedgerLine, MoneyRule } from '@bizcity/platform/core/money-invariants';
// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 (R-CORE-8) — bỏ IngestResult / LedgerQuery / LedgerQueryRow khỏi mặt tiền chung: kiểu SỔ của kế toán
//   (gói cổng sổ / @bizcity/accounting-contracts). Đo open-ketoan @ 0237a4d: không module nào lấy ba kiểu này từ @bizcity/module-sdk (Kernel lấy từ @ketoan/contracts).
export type { DocRef } from '@bizcity/contracts';

/**
 * docRef của chứng từ module: `<module>.<loại>:<id>` (bizcity_document@1 §3) — dùng cho ctx.documents.*, sự kiện, liên kết.
 * @bizcity-role DOC FND
 */
export function docRef(type: string, id: string | number): string {
  const ref = `${type}:${id}`;
  if (!DOC_REF_RE.test(ref)) throw new Error(`docRef "${ref}" sai khuôn <module>.<loại>:<id>`);
  return ref;
}

// ── Module ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type { ModuleManifestLike, ModuleScreen, ModuleScreenOperation, ModuleScreenKind } from './manifest.js';
// [2026-11-17 05:30 PM khanhtd] NT-HT-003 — GĐ4: kiểm khai màn × thao tác (dùng ở defineModule và bộ kiểm module)
export { moduleScreens, screenErrors } from './manifest.js';
// [2026-11-25 08:55 PM Võ Hoàng] FLOW — platform.secrets: đọc / kiểm khai secrets[] của manifest (đóng góp)
export { moduleSecrets, secretsErrors } from './manifest.js';

// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 — vòng đời + phụ thuộc + kế hoạch cài (PHASE-005 · 50)
export { CORE_VERSION, satisfies, validRange, planModules, dependentsOf, extensionErrors } from './vong-doi.js';
export type { ModuleRequires, ModuleLifecycle, LifecycleCtx, ModuleExtension, PlannableModule, ModuleMessages } from './vong-doi.js';
// [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 — khai chữ ngoài defineModule (vd chữ của màn web dùng chung) và kiểm khoá dịch (đóng góp)
export { defineMessages, isMessageId, messageErrors } from '@bizcity/platform/core/i18n';
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — khám thư mục module drop-in (chỉ đọc tệp, không chạy mã module)
export { inspectModuleDir, MANIFEST_FILE, ENTRY_FILE } from './discover.js';
export type { InspectContext, InspectReport, InspectPlan, InstalledModule } from './discover.js';

/**
 * A checked module definition, ready to register: manifest, actions, subscribers, hooks, entities, screens, settings, permissions, migrations and lifecycle.
 * @bizcity-role CTR RNT
 */
export interface ModuleDef {
  manifest: ModuleManifestLike;
  actions: AnyActionDef[];
  subscribers: SubscriberDef[];
  hooks: HookDef[];
  // [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 — phần khai báo mở rộng (mặc định rỗng)
  requires: ModuleRequires;
  entities: readonly { key: string }[];
  screens: readonly { key: string }[];
  settings: readonly string[];
  permissions: readonly string[];
  // [2026-12-26 10:35 PM Johnny Chu - Chu Hoàng Anh] LANES 142 — một hay nhiều thư mục migration — vẫn một dãy của module.
  migrations?: URL | string | readonly (URL | string)[];
  lifecycle: ModuleLifecycle;
  messages?: ModuleMessages; // [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 (đóng góp)
}

// [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 — danh mục chữ của module: kiểm (không đăng ký) và đăng ký vùng tên = khoá module (đóng góp)
/** Lỗi khuôn của `messages` (chưa đăng ký gì); không khai thì rỗng. */
function moduleMessageErrors(key: string, msgs: ModuleMessages | undefined): string[] {
  return msgs ? messageErrors(key, msgs).map((e) => `messages: ${e}`) : [];
}
/** Đăng ký `messages` vào vùng tên `key` (gọi sau khi đã kiểm); trả mảnh trường để trải vào ModuleDef đã đóng băng. */
function registerModuleMessages(key: string, msgs: ModuleMessages | undefined): { messages?: ModuleMessages } {
  if (!msgs) return {};
  defineMessages(key, msgs);
  return { messages: msgs };
}

/**
 * Nối mã của module vào manifest `bizcity.module.json` (bizcity_module@1). Kiểm ngay khi nạp module, lỗi là dừng:
 *   - manifest đúng contract, kind module;
 *   - mỗi action có id `<key>.…` (STD-ACT-6; miễn bằng waiver STD-ACT-6 còn hạn) và nằm trong `manifest.actions`;
 *   - mỗi subscriber có module = key, id `<key>.…`.
 * Schema đầy đủ, năng lực, docType: bộ kiểm (SC-CON-2) — không lặp ở đây.
 * @bizcity-role RNT GRD
 */
export function defineModule(def: { manifest: ModuleManifestLike; actions?: AnyActionDef[]; subscribers?: SubscriberDef[]; hooks?: HookDef[] } & ModuleExtension): ModuleDef {
  const m = def.manifest;
  const bad: string[] = [];
  if (m.contract !== 'bizcity_module@1') bad.push(`contract "${m.contract}" (cần bizcity_module@1)`);
  if (m.kind !== 'module') bad.push(`kind "${m.kind}" (defineModule chỉ cho module)`);
  const today = new Date().toISOString().slice(0, 10);
  const waived = new Set((m.waivers ?? []).filter((w) => w.expires && w.expires >= today).map((w) => w.rule));
  // [2026-12-04 10:20 AM Johnny Chu - Chu Hoàng Anh] MOD-1.7 — chủ chốt 2026-12-04 (bizcity_module@1 1.7.0-draft, bizcity-platform #58): action Core SINH cho thực thể module khai trong `entities`
  //   coi là đã khai — manifest.actions chỉ liệt kê action module tự viết. Trước đây Core thêm action sinh (import-template, import-start) ⇒ mọi module có thực thể không nạp được (open-silk L-143).
  const generated = (def.entities ?? []).flatMap((e) => Object.values((e as { actions?: Record<string, { id: string } | undefined> }).actions ?? {}).filter((a): a is { id: string } => !!a).map((a) => a.id));
  const declared = new Set([...(m.actions ?? []), ...generated]);
  for (const a of def.actions ?? []) {
    if (!a.id.startsWith(`${m.key}.`) && !waived.has('STD-ACT-6')) bad.push(`action ${a.id} phải bắt đầu "${m.key}." (STD-ACT-6)`);
    if (!declared.has(a.id)) bad.push(`action ${a.id} chưa khai trong manifest.actions (STD-MOD-2)`);
  }
  for (const s of def.subscribers ?? []) {
    if (s.module !== m.key) bad.push(`subscriber ${s.id}: module "${s.module}" ≠ "${m.key}"`);
    if (!s.id.startsWith(`${m.key}.`)) bad.push(`subscriber ${s.id} phải bắt đầu "${m.key}."`);
  }
  for (const h of def.hooks ?? []) if (h.module !== m.key) bad.push(`hook ${h.id}: module "${h.module}" ≠ "${m.key}"`);
  // [2026-11-17 05:30 PM khanhtd] NT-HT-003 — GĐ4: màn khai sai (quyền chưa khai, sai tiền tố, thiếu xem) → không nạp module
  bad.push(...screenErrors(m));
  // [2026-11-25 08:55 PM Võ Hoàng] FLOW — platform.secrets: bí mật khai sai (tên ngoài tiền tố module, phạm vi lạ, thiếu nhãn) → không nạp module (đóng góp)
  bad.push(...secretsErrors(m));
  // [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 — khai báo mở rộng: tiền tố khoá module, requires.core khớp bản lõi đang chạy, requires.modules đúng khuôn, lifecycle là hàm
  bad.push(...extensionErrors(m.key, def));
  bad.push(...moduleMessageErrors(m.key, def.messages)); // [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 — chữ sai ⇒ không nạp module (đóng góp)
  if (bad.length) throw new Error(`Module ${m.id ?? m.key}: ${bad.join('; ')}`);
  // [2026-11-25 11:32 PM Võ Hoàng] FLOW — platform.secrets: khai secrets[] → ctx.secrets nhận tên đã khai; tự thêm action đọc cho khoá app <key>.secrets.read (GET /api/v1/m/<key>/secrets/read, quyền secrets:read:<key>) (đóng góp)
  const messages = registerModuleMessages(m.key, def.messages); // [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 — vùng tên = khoá module; core.i18n.catalog trả cho web (đóng góp)
  const secrets = moduleSecrets(m);
  const actions = [...(def.actions ?? [])];
  if (secrets.length) {
    registerModuleSecrets(m.key, secrets);
    if (!actions.some((a) => a.id === `${m.key}.secrets.read`)) actions.push(defineSecretsReadAction(m.key));
  }
  return Object.freeze({
    manifest: m, actions, subscribers: def.subscribers ?? [], hooks: def.hooks ?? [],
    requires: def.requires ?? {}, entities: def.entities ?? [], screens: def.screens ?? [], settings: def.settings ?? [], permissions: def.permissions ?? [],
    ...(def.migrations !== undefined ? { migrations: def.migrations } : {}), lifecycle: def.lifecycle ?? {},
    ...messages,
  });
}
