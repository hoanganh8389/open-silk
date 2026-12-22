// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 02:12 PM Johnny Chu - Chu Hoàng Anh] S005-F3-2 — web-shell lớp hiện (ADR-0005): ListScreen / FormSheet / DetailScreen / ScreenRenderer vẽ từ metadata
// defineScreen (mockup f1 danh sách, f3 tấm form, f2 chi tiết). Mọi đọc / ghi qua `call(actionId, input)` của app; không fetch, không router riêng — trạng thái
// danh sách nằm trên URL (`search`, `onSearch`). className tiền tố `bz-` để app gắn CSS / token bizcity_ux@1.
import { createContext, useContext, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
// [2026-11-30 06:50 PM Johnny Chu - Chu Hoàng Anh] S007-V-6 — khe mở rộng công khai trên màn danh sách / form / chi tiết (slots.tsx)
import { Slot, slotId } from './slots.js';
// [2026-12-04 10:22 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 — sheet "Nhập từ tệp"
import { ImportSheet } from './import-sheet.js';
import { fieldKind } from './field-kinds.js';
import { extChanged, extEmpty, extInfo, extInitial, extSaveError, isMasked, sourceLabel, type ExtValues } from './extension-model.js';
import { currentView, normSearch, SAVED_VIEW_NAME_MAX, savedViewsOf, sharedDeleteState, sharedOverwriteWarning, sharedSameName, sharedViewLine, sharedViewsError, sharedViewsOfResult, sharedViewsOff, sharedRolesLabel, viewNameError, withoutView, withView, type RoleOption, type SharedView, type SharedViews, type ViewAudience } from './saved-views-model.js';
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — mọi chữ người dùng thấy trong file này đi qua useT() (khoá `shell`); không provider ⇒ tiếng Việt như cũ
import { shellT, useT, type ShellT } from './i18n.js';
// [2026-12-08 12:36 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3c — bảng danh sách = DataGrid (chế độ máy chủ)
import { DataGrid } from './data-grid.js';
import { cellToCoreFilters, coreFiltersToCell, type Column } from './grid-model.js';
// [2026-12-19 02:10 AM Võ Hoàng] PHASE-008 VFER-015 — số đếm trên màn qua formatter chung `num` (R-STD-I18N-10), trả nợ I18N-FORMAT mà VFER-017 dời (đóng góp)
import { intlLocale, num, parseNum } from './format.js';
// [2026-12-08 09:51 PM Johnny Chu - Chu Hoàng Anh] S003-15a — lưu trữ / khôi phục + phạm vi danh sách; hộp xác nhận của ui-kit (không window.confirm)
import { archiveActionOf, archiveVerbFor, bulkArchiveVerb, hasArchiveScope, recordName, runArchive, scopeOf, withScope, type ArchiveVerb } from './archive-model.js';
import { Btn, Confirm, useSheetBehavior } from './ui-kit.js';
// [2026-12-09 08:58 PM Johnny Chu - Chu Hoàng Anh] S003-15e — ô "Kỳ": bộ kỳ của lõi (date-model) thay period-model
import { PERIOD_KEYS } from './date-model.js';
// [2026-12-09 08:33 PM Johnny Chu - Chu Hoàng Anh] S003-15d — ghim ngăn bộ lọc bên trái
import { canPin, readFilterPinned, saveFilterPinned } from './filter-pin-model.js';
import { exportColumns, hiddenColumnsOf, runExport, nextColumnsValue } from './column-prefs-model.js';
import { applyColumnDraft, applyFilterDraft, clearColumnFilter, countTotal, draftOfPreset, draftPreset, filterDraft, hasPeriod, opLabel, pageSizeOf, PAGE_SIZES, type FilterDraftRow, type ListState, bulkSummary, filterChips, formInput, labelOf, runBulk, listInput, listUrl, parseListUrl, serverErrors, validateForm, viewState, type FieldMeta, type RefMeta, type ScreenMeta, type ViewState } from './model.js';

/**
 * Function type that invokes a core action by id with an input object and resolves to its result.
 * @bizcity-role CTR RNT
 */
export type Call = (actionId: string, input: Record<string, unknown>) => Promise<any>;
type Err = { code?: string; message?: string; details?: { field?: string; issues?: { path?: (string | number)[]; message: string }[]; remedy?: { hint?: string } } } | null;

function StateBox({ state, error, empty }: { state: ViewState; error?: Err; empty?: string }): ReactElement | null {
  const { t } = useT();
  if (state === 'loading') return <div className="bz-state bz-loading" role="status">{t('state.loading')}</div>;
  if (state === 'forbidden') return <div className="bz-state bz-forbidden" role="alert">{t('state.forbidden')}</div>;
  if (state === 'error') return <div className="bz-state bz-error" role="alert">{error?.message ?? t('state.error')}{error?.details?.remedy?.hint ? t('state.hint_suffix', { hint: error.details.remedy.hint }) : ''}</div>;
  if (state === 'empty') return <div className="bz-state bz-empty">{empty ?? t('state.empty')}</div>;
  return null;
}

// [2026-11-30 06:58 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — hiện giá trị qua sổ kiểu trường (tiền / số không qua Number — giữ đúng chuỗi thập phân)
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — `t` tuỳ chọn để chữ của kiểu (vd Có / Không) theo ngôn ngữ
const show = (v: unknown, type?: string, scale?: number, t?: ShellT): string => fieldKind(type).display(v, { scale }, t);

/**
 * Props of `ListScreen`: screen `meta`, `call`, URL `search` and `onSearch`, optional initial data, open / create / export callbacks and personal view / column preference keys.
 * @bizcity-role CTR UIX
 */
export interface ListProps {
  meta: ScreenMeta; call: Call; search: string; onSearch: (search: string) => void;
  /** Dữ liệu sẵn (render lần đầu / máy chủ); có thì không gọi action ở lần đầu. */
  initial?: { rows: Record<string, unknown>[]; next?: string | null; total?: number; sums?: Record<string, number> } | { error: Err };
  onOpen?: (id: string) => void; onCreate?: () => void; onExported?: (file: { filename?: string; content?: string; format: string }) => void;
  // [2026-12-02 06:42 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — khoá tuỳ chọn cá nhân (json) app đã khai cho bộ lọc đã lưu; không truyền ⇒ không có "★ Bộ lọc của tôi"
  viewsKey?: string;
  // [2026-12-09 07:49 PM Johnny Chu - Chu Hoàng Anh] S003-15b — dòng chọn sẵn (render máy chủ / test thanh thao tác hàng loạt)
  initialPicked?: string[];
  // [2026-12-09 08:33 PM Johnny Chu - Chu Hoàng Anh] S003-15d — ngăn bộ lọc ghim sẵn (render máy chủ / test); không truyền ⇒ đọc lựa chọn của máy sau khi gắn
  initialPinned?: boolean;
  // [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 — khoá tuỳ chọn cá nhân (json) app đã khai cho cột ẩn theo người; không truyền ⇒ cột ẩn nhớ theo máy như trước
  columnsKey?: string;
  /** Giá trị khoá cột đã đọc sẵn (render máy chủ / test); có thì không đọc lại ở lần đầu. */
  initialColumns?: unknown;
}
// [2026-12-04 12:11 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 — chủ chốt 2026-12-04: "nhấn Thêm lọc vẫn bị đẩy xuống, chuẩn hoá view framework thành MỞ SHEET". Trước đây FormSheet / FilterSheet
//   là khối nằm trong dòng trang (đẩy bảng xuống, form thay cả danh sách). Một khung chung cho MỌI sheet của view framework: lớp phủ cố định, panel bên phải (điện thoại: từ dưới lên),
//   Esc ở bất kỳ đâu + bấm nền để đóng (không đóng khi đang lưu), khoá cuộn trang, đưa con trỏ vào ô đầu, aria-modal. Ruột sheet giữ nguyên (bz-sheet, bz-f-*), như ui-kit Sheet về hành vi;
//   gộp hẳn mã vẽ với ui-kit Sheet là bước sau của Q-DT-5 (PHASE-005 · 42).
/**
 * Khung lớp phủ cho một sheet: đặt `<aside className="bz-sheet">` vào trong.
 * @bizcity-role UIX
 */
export function SheetFrame({ onClose, busy, children }: { onClose: () => void; busy?: boolean; children?: ReactNode }): ReactElement {
  // [2026-12-09 09:32 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2a — hành vi lấy từ ui-kit (useSheetBehavior) — một mã cho mọi sheet; khung + CSS .bz-sheet-overlay giữ (L-99: màn trông như nhau dù có ui-kit hay không)
  const ref = useRef<HTMLDivElement>(null);
  useSheetBehavior(true, onClose, { busy, root: ref });
  return <div ref={ref} className="bz-sheet-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>{children}</div>;
}

// [2026-12-04 10:47 AM Johnny Chu - Chu Hoàng Anh] DX-UI — chủ báo "xuất xlsx / csv / json chưa dùng được": ListScreen chỉ đưa kết quả cho onExported, app mẫu không truyền ⇒ bấm không có gì.
//   App không tự xử lý ⇒ trình duyệt TẢI TỆP về (csv / json / ndjson: chữ; xlsx: base64 ⇒ byte). App vẫn có thể truyền onExported để tự làm.
/**
 * Tải tệp xuất của lõi (`<entity>.export`) về máy người dùng. Không có `document` (SSR / test) ⇒ không làm gì.
 * @bizcity-role UIX
 */
export function downloadExport(file: { filename?: string; content?: string; contentType?: string; encoding?: string; format: string }): void {
  if (typeof document === 'undefined' || !file.content) return;
  const body = file.encoding === 'base64' ? Uint8Array.from(atob(file.content), (c) => c.charCodeAt(0)) : file.content;
  const url = URL.createObjectURL(new Blob([body], { type: file.contentType ?? 'application/octet-stream' }));
  const a = document.createElement('a'); a.href = url; a.download = file.filename ?? `export.${file.format}`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Metadata-driven list screen: search, filters, sorting, paging, hidden columns, saved views, bulk actions (including archive) and export, with state kept in the URL.
 * @bizcity-role UIX DAT
 */
export function ListScreen({ meta, call, search, onSearch, initial, onOpen, onCreate, onExported, viewsKey, initialPicked, initialPinned, columnsKey, initialColumns }: ListProps): ReactElement {
  const { t, locale } = useT();
  // [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — số đếm trong câu theo ngôn ngữ đang chọn (intlLocale), không cố định vi-VN (đóng góp)
  const st = parseListUrl(search, meta);
  const first = initial && 'rows' in initial ? initial : null;
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(first?.rows ?? null);
  const [next, setNext] = useState<string | null>(first?.next ?? null);
  const [error, setError] = useState<Err>(initial && 'error' in initial ? initial.error : null);
  const [picked, setPicked] = useState<string[]>(initialPicked ?? []);
  // [2026-11-30 08:33 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-27 / L-28 — khoá nút hàng loạt khi đang chạy; câu báo kết quả từng dòng
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNote, setBulkNote] = useState<{ text: string; bad: boolean } | null>(null);
  // [2026-12-09 07:47 PM Johnny Chu - Chu Hoàng Anh] S003-15b — việc lưu trữ hàng loạt đang chờ xác nhận (hàm chạy khi bấm Lưu trữ trong hộp hỏi)
  const [bulkAsk, setBulkAskRaw] = useState<(() => void) | null>(null);
  const setBulkAsk = (f: (() => void) | null) => setBulkAskRaw(() => f);
  const [filterOpen, setFilterOpen] = useState(false);
  // [2026-12-09 08:33 PM Johnny Chu - Chu Hoàng Anh] S003-15d — ngăn bộ lọc ghim bên trái: đọc kho của máy SAU khi gắn (máy chủ không có kho ⇒ vẽ giống nhau, không lệch khi hydrate)
  const [pinned, setPinned] = useState<boolean>(initialPinned ?? false);
  useEffect(() => { if (initialPinned === undefined && readFilterPinned()) setPinned(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pin = (v: boolean) => { saveFilterPinned(v); setPinned(v); setFilterOpen(false); };
  // [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 — cột ẩn theo người: đọc core.me.meta một lần; lõi chưa gắn / lỗi đọc ⇒ dùng lựa chọn của máy (không chặn bảng). Đổi ⇒ ghi ngay, lỗi ⇒ trả lại + câu báo.
  const [colVal, setColVal] = useState<unknown>(initialColumns);
  const [colReady, setColReady] = useState<boolean>(!!columnsKey && initialColumns !== undefined);
  const [colErr, setColErr] = useState<string | null>(null);
  useEffect(() => {
    if (!columnsKey || initialColumns !== undefined) return;
    let live = true;
    call('core.me.meta.list', { prefix: columnsKey }).then((r) => { if (live) { setColVal((r as { values?: Record<string, unknown> } | null)?.values?.[columnsKey]); setColReady(true); } }, () => undefined);
    return () => { live = false; };
  }, [call, columnsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // [2026-12-09 10:54 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột (doc 43 §4) — cột bảng đang ẩn (DataGrid báo sau khi gắn; trước đó lấy từ giá trị theo người đã đọc sẵn) ⇒ xuất đúng cột đang hiện
  const [gridHidden, setGridHidden] = useState<string[]>(() => (columnsKey && initialColumns !== undefined ? hiddenColumnsOf(initialColumns, meta.key) ?? [] : []));
  const [expNote, setExpNote] = useState<string | null>(null);
  const saveCols = (next: string[] | null) => {
    if (!columnsKey) return;
    const before = colVal;
    const value = nextColumnsValue(colVal, meta.key, next);
    setColVal(value); setColErr(null);
    call('core.me.meta.set', { key: columnsKey, value }).then(() => undefined, (e: { message?: string; code?: string }) => {
      setColVal(before); setColErr(t('list.columns_save_failed', { message: String(e?.message ?? e?.code ?? '') }));
    });
  };
  // [2026-12-04 10:22 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 — nút "Nhập…" (n1) mở sheet nhập; ghi xong ⇒ tải lại danh sách (tick), câu "Đã nhập N" trên danh sách
  const [importOpen, setImportOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const [imported, setImported] = useState<number | null>(null);
  // [2026-12-02 07:35 PM Johnny Chu - Chu Hoàng Anh] S007-V2-6 — chủ chốt: "Tải thêm" NỐI trang sau vào danh sách đang xem (liền mạch), không đổi URL
  //   (bộ lọc / sắp vẫn trên URL; F5 về trang đầu của cùng bộ lọc). Đang tải thêm ⇒ khoá nút; lỗi ⇒ câu + nút thử lại, giữ các dòng đã có.
  const [more, setMore] = useState<'idle' | 'busy' | Err>('idle');
  // [2026-12-08 12:36 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3c — ô lọc theo cột gõ sai (giá trị / phép lọc lõi không nhận) ⇒ báo ngay ở ô, không gửi
  const [cellErr, setCellErr] = useState<Record<string, string>>({});
  const gridWords = { yes: t('grid.yes'), no: t('grid.no'), blank: t('grid.blank'), total: t('grid.total') };
  // [2026-12-04 02:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-4 (chủ chốt 2026-12-04) — dòng tổng: chỉ xin `sums=1` khi màn có cột khai sum; tổng do CSDL cộng theo ĐÚNG bộ lọc
  //   (cả các trang chưa tải), lấy từ trang đầu; "Tải thêm" không đổi tổng. Lõi không cộng lẫn (sumOnlyWith) ⇒ cột vắng trong meta.sums ⇒ "—" kèm lời nhắc lọc.
  const wantSums = !!meta.list?.columns.some((c) => c.sum);
  const [sums, setSums] = useState<Record<string, number> | null>(first?.sums ?? null);
  // [2026-12-09 09:17 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 — tổng số dòng theo bộ lọc: null = chưa đếm; đổi bộ lọc / nạp lại ⇒ về null
  const [total, setTotal] = useState<number | null>(first?.total ?? null);
  const [counting, setCounting] = useState<'idle' | 'busy' | Err>('idle');
  const size = pageSizeOf(st);
  const count = () => {
    if (counting === 'busy') return;
    setCounting('busy');
    void countTotal(call, meta.list!.action, meta.list!.fixed, st).then((r) => { if (r.ok) { setTotal(r.total); setCounting('idle'); } else setCounting(r.error); });
  };
  const loadMore = () => {
    if (!next || more === 'busy') return;
    setMore('busy');
    call(meta.list!.action, { ...meta.list!.fixed, ...listInput({ ...st, cursor: next }) }).then((r) => {
      setRows((old) => [...(old ?? []), ...((r?.data ?? []) as Record<string, unknown>[])]); setNext(r?.meta?.nextCursor ?? null); setMore('idle');
    }, (e) => setMore(e ?? { message: t('list.load_more_failed') }));
  };
  // [2026-12-02 03:33 PM Johnny Chu - Chu Hoàng Anh] S007-V2-2 — cột số / tiền lấy số lẻ (scale) từ trường form cùng tên ⇒ danh sách và chi tiết hiện như nhau (lõi không gửi scale ở list.columns)
  const scaleOf: Record<string, number | undefined> = Object.fromEntries((meta.form?.fields ?? []).map((f) => [f.name, f.scale]));
  // [2026-12-02 03:33 PM Johnny Chu - Chu Hoàng Anh] S007-V2-3 — cột trạng thái chứng từ hiện nhãn của màn (detail.document.states)
  const states = meta.detail?.document?.states;
  const key = listUrl(st);
  useEffect(() => {
    if (initial && tick === 0 && key === listUrl(parseListUrl(search, meta))) return; // lần đầu đã có dữ liệu
    let live = true;
    setRows(null); setError(null); setMore('idle'); setSums(null); setTotal(null); setCounting('idle');
    call(meta.list!.action, { ...meta.list!.fixed, ...listInput(st), ...(wantSums ? { sums: '1' } : {}) }).then((r) => {
      if (live) { setRows(r?.data ?? []); setNext(r?.meta?.nextCursor ?? null); setSums((r?.meta?.sums as Record<string, number> | undefined) ?? null); }
    }, (e) => { if (live) setError(e); });
    return () => { live = false; };
  }, [key, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!meta.list) return <StateBox state="error" error={{ message: t('list.no_list') }} />;
  const state = viewState({ rows, error });
  const create = meta.actions.find((a) => a.verb === 'create');
  // [2026-12-09 08:33 PM Johnny Chu - Chu Hoàng Anh] S003-15d — đã ghim (và màn có bộ lọc) ⇒ lớp bz-has-pin chừa chỗ cột trái; điện thoại CSS bỏ cột, nút "＋ Thêm lọc" mở sheet như cũ
  return (
    <section className={`bz-list${pinned && meta.list.filters.length > 0 ? ' bz-has-pin' : ''}`} aria-label={meta.label}>
      {pinned && meta.list.filters.length > 0 && <FilterSheet key={listUrl(st)} meta={meta} st={st} pinned onPin={pin} onClose={() => pin(false)} onApply={(next) => onSearch(listUrl(next))} />}
      <header className="bz-toolbar">
        <h1>{meta.label}</h1>
        {meta.list.search.length > 0 && (
          // [2026-12-04 10:47 AM Johnny Chu - Chu Hoàng Anh] DX-UI — ô tìm không điều khiển (defaultValue) giữ chữ cũ khi URL bỏ q ⇒ key theo q để vẽ lại đúng giá trị đang lọc
          <input className="bz-search" type="search" placeholder={t('list.search_placeholder', { fields: meta.list.search.map((n) => meta.list!.columns.find((c) => c.name === n)?.label ?? n).join(', ').toLowerCase() })}
            key={st.q} defaultValue={st.q} onKeyDown={(e) => { if (e.key === 'Enter') onSearch(listUrl({ ...st, q: (e.target as HTMLInputElement).value, cursor: '' })); }} />
        )}
        {/* [2026-12-09 07:47 PM Johnny Chu - Chu Hoàng Anh] S003-15b — thanh công cụ chuẩn theo mockup f15 (chủ duyệt 2026-11-28): thứ tự cố định Thêm | Nạp · Xuất · Nhập | khe app;
            nút không có quyền thì không có (lõi chỉ gửi action được làm). Xuất nhiều định dạng ⇒ "Xuất ▾" (details/summary, không thêm trạng thái), một định dạng ⇒ một nút. */}
        <div className="bz-tb-actions">
          {create && <button type="button" className="bz-primary" onClick={() => onCreate?.()}>+ {create.label}</button>}
          {create && <span className="bz-tb-sep" aria-hidden="true" />}
          <button type="button" className="bz-reload" data-act="reload" disabled={state === 'loading'} onClick={() => setTick((n) => n + 1)}>{t('list.reload')}</button>
          {/* [2026-12-04 10:22 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 (bàn giao #288) — app không xử lý ⇒ tự tải tệp về; xlsx là base64 ⇒ giải đúng (trước: kết quả xuất bị bỏ) */}
          {meta.export && (() => {
            const exp = meta.export;
            // [2026-12-09 10:54 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột (doc 43 §4) — gửi columns khi đang ẩn cột; lõi chưa làm theo (kết quả không có đúng columns) ⇒ vẫn giao tệp + câu báo
            const declared = meta.list?.columns.map((c) => c.name) ?? [];
            const cols = exportColumns(declared, gridHidden);
            const run = (f: string) => { setExpNote(null); return runExport(call, exp.action, { ...meta.list?.fixed, ...listInput(st), format: f }, cols).then(({ result, allColumns }) => {
              if (allColumns) setExpNote(t('list.export_cols_unsupported', { total: declared.length }));
              (onExported ?? downloadExport)({ ...(result as Record<string, unknown>), format: f });
            }, setError); };
            const colsHint = cols ? <small className="bz-export-cols" data-cols={cols.length}>{t('list.export_cols', { shown: cols.length, total: declared.length })}</small> : null;
            const btn = (f: string, close?: boolean) => <button key={f} type="button" className="bz-export" onClick={(e) => { if (close) (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open'); void run(f); }}>{t('list.export', { format: f.toUpperCase() })}</button>;
            if (exp.formats.length <= 1) return <>{exp.formats.map((f) => btn(f))}{colsHint}</>;
            return <details className="bz-tb-menu"><summary>{t('list.export_menu')}</summary><div className="bz-tb-pop" role="menu">{colsHint}{exp.formats.map((f) => btn(f, true))}</div></details>;
          })()}
          {meta.import && <button type="button" className="bz-import" onClick={() => { setImported(null); setImportOpen(true); }}>{t('import.open')}</button>}
          <Slot name={slotId('list', meta.key, 'toolbar-trailing')} ctx={{ call, screen: meta }} />
        </div>
      </header>
      <div className="bz-chips">
        {/* [2026-12-08 09:51 PM Johnny Chu - Chu Hoàng Anh] S003-15a — phạm vi "Đang dùng / Đã lưu trữ" (thực thể lưu trữ được): đổi URL, về trang đầu, giữ tìm / lọc / sắp */}
        {hasArchiveScope(meta) && <span className="bz-scope" role="group" aria-label={t('archive.scope_label')}>
          {(['active', 'archived'] as const).map((s) => <button key={s} type="button" data-scope={s} aria-pressed={scopeOf(st) === s}
            onClick={() => { if (scopeOf(st) !== s) onSearch(listUrl(withScope(st, s))); }}>{t(`archive.scope_${s}`)}</button>)}
        </span>}
        {filterChips(meta, st, t).map((c) => (
          <span key={`${c.field}.${c.op}`} className="bz-chip">{c.text}<button type="button" aria-label={t('list.remove_filter', { filter: c.text })} onClick={() => onSearch(listUrl(c.without))}>✕</button></span>
        ))}
        {/* [2026-12-02 04:13 PM Johnny Chu - Chu Hoàng Anh] S007-V2-4 — "＋ Thêm lọc" (mockup f1) mở sheet Tất cả bộ lọc */}
        {meta.list.filters.length > 0 && <button type="button" className="bz-chip bz-chip-add" aria-expanded={filterOpen} onClick={() => { if (pinned && canPin()) (document.querySelector('.bz-flt-pinned input, .bz-flt-pinned select') as HTMLElement | null)?.focus(); else setFilterOpen(true); }}>{t('list.add_filter')}</button>}
        {/* [2026-12-02 06:42 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — "★ Bộ lọc của tôi" bên phải hàng chip (mockup f1) */}
        {viewsKey && <SavedViews meta={meta} call={call} viewsKey={viewsKey} search={search} onSearch={onSearch} />}
      </div>
      {importOpen && <ImportSheet meta={meta} call={call} onClose={() => setImportOpen(false)} onWritten={({ count }) => { setImported(count); setTick((n) => n + 1); }} />}
      {imported !== null && !importOpen && <div className="bz-state bz-ok" role="status">{t('import.done', { count: num(imported, { locale: intlLocale(locale) }), label: meta.label.toLowerCase() })}</div>}
      {filterOpen && <FilterSheet meta={meta} st={st} onPin={pin} onClose={() => setFilterOpen(false)} onApply={(next) => { setFilterOpen(false); onSearch(listUrl(next)); }} />}
      {picked.length > 0 && meta.bulk.length > 0 && (
        <div className="bz-bulk">{t('list.selected', { count: picked.length })}{meta.bulk.map((b) => {
          // [2026-12-09 07:47 PM Johnny Chu - Chu Hoàng Anh] S003-15b — nút lưu trữ hàng loạt: nhãn theo phạm vi (Lưu trữ… / Khôi phục), Lưu trữ hỏi xác nhận kèm số dòng, Khôi phục
          //   gửi restore:true. Trước đây nút hiện nhãn thô "Lưu trữ / khôi phục …", chạy ngay không hỏi và luôn gửi restore:false (ở phạm vi Đã lưu trữ không khôi phục được).
          const bv = bulkArchiveVerb(b, st);
          const label = bv ? t(bv === 'restore' ? 'archive.restore' : 'archive.archive') : b.label;
          const go = () => {
            setBulkBusy(true); setBulkNote(null); setBulkAsk(null);
            runBulk(call, b.id, picked, bv ? { restore: bv === 'restore' } : undefined).then((res) => {
              const s = bulkSummary(res, t);
              setBulkBusy(false); setBulkNote({ text: `${bv ? t(bv === 'restore' ? 'archive.restore' : 'archive.archive_now') : b.label}: ${s.text}`, bad: s.failed.length > 0 });
              setPicked(s.failed.map((f) => f.id));
              onSearch(listUrl({ ...st, cursor: '' }));
            });
          };
          return <button key={b.id} type="button" disabled={bulkBusy} aria-busy={bulkBusy} {...(bv ? { 'data-act': bv } : {})} onClick={() => (bv === 'archive' ? setBulkAsk(go) : go())}>{label}</button>;
        })}</div>
      )}
      <Confirm open={bulkAsk !== null} title={t('archive.bulk_title', { count: picked.length, label: meta.label.toLowerCase() })}
        consequence={t('archive.consequence', { label: meta.label.toLowerCase() })} confirmLabel={t('archive.archive_now')} busy={bulkBusy}
        onConfirm={() => bulkAsk?.()} onCancel={() => setBulkAsk(null)} />
      {bulkNote && <div className={`bz-state ${bulkNote.bad ? 'bz-error' : 'bz-ok'}`} role={bulkNote.bad ? 'alert' : 'status'}>{bulkNote.text}</div>}
      <Slot name={slotId('list', meta.key, 'before-table')} ctx={{ call, screen: meta }} />
      {/* [2026-12-08 09:51 PM Johnny Chu - Chu Hoàng Anh] S003-15a — phạm vi Đã lưu trữ rỗng ⇒ câu riêng */}
      {colErr && <div className="bz-state bz-error bz-col-err" role="alert">{colErr}</div>}
      {expNote && <div className="bz-state bz-warn bz-export-note" role="status">{expNote}</div>}
      <StateBox state={state} error={error} empty={t(st.archived ? 'archive.empty' : 'list.empty', { label: meta.label.toLowerCase() })} />
      {/* [2026-12-08 12:36 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3c (Q-UI-1) — bảng danh sách vẽ bằng DataGrid chế độ MÁY CHỦ: sắp (Shift thêm cột) và ô lọc theo cột
          thành bộ lọc lõi trên URL; tích chọn hàng loạt; dòng tổng theo bộ lọc do CSDL cộng (Q-DT-4); điện thoại thành thẻ theo nhãn cột (L-30). */}
      {state === 'ready' && <DataGrid<Record<string, unknown>>
        rows={rows!} rowKey={(r) => String(r.id ?? '')} storageKey={`list.${meta.key}`} onRowClick={(r) => onOpen?.(String(r.id ?? ''))}
        footerLabel={wantSums ? t('list.sum_row') : false} footerRowClassName="bz-sum-row"
        columns={meta.list.columns.map((c): Column<Record<string, unknown>> => ({
          key: c.name, header: c.label, noSort: !c.sort, className: `bz-col-${c.type}`,
          type: c.type === 'money' ? 'money' : c.type === 'number' ? 'number' : undefined, sum: !!c.sum,
          // [2026-11-30 11:03 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-36 — đọc row[ref.field] (#144)
          render: (r) => (c.ref ? String(r[c.ref.field ?? `${c.name}__display`] || show(r[c.name], c.type)) : c.valueLabels ? labelOf(r[c.name], c.valueLabels) : c.type === 'status' && states?.[String(r[c.name])] ? states[String(r[c.name])]!.label : show(r[c.name], c.type, scaleOf[c.name], t)),
          ...(c.sum ? { footer: sums && sums[c.name] !== undefined ? show(sums[c.name], c.type, scaleOf[c.name], t) : <span className="bz-hint" title={t('list.sum_needs_filter')}>—</span> } : {}),
        }))}
        server={{
          sort: st.sort.map((x) => ({ key: x.field, dir: x.dir })),
          sortable: (k) => !!meta.list!.columns.find((c) => c.name === k)?.sort,
          onSort: (k, add) => {
            const s0 = st.sort.find((x) => x.field === k);
            const dir: 'asc' | 'desc' = s0?.dir === 'asc' ? 'desc' : 'asc';
            const sort = add ? (s0 ? st.sort.map((x) => (x.field === k ? { ...x, dir } : x)) : [...st.sort, { field: k, dir: 'asc' as const }]) : [{ field: k, dir }];
            onSearch(listUrl({ ...st, cursor: '', sort }));
          },
          filterable: (k) => meta.list!.filters.some((x) => x.name === k),
          filters: Object.fromEntries(meta.list.filters.map((x) => [x.name, coreFiltersToCell(st.filters, x, gridWords)])),
          filterErrors: cellErr,
          // [2026-12-09 10:21 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 — phễu ở tiêu đề: sáng khi cột đang có bộ lọc trên URL; ô nổi dùng cùng bộ phép với sheet lọc
          headerFilter: {
            active: (k) => st.filters.some((x) => x.field === k),
            render: (k, close) => <ColumnFilterPop meta={meta} st={st} field={k} onClose={close} onApply={(next) => onSearch(listUrl(next))} />,
          },
          onFilter: (k, text) => {
            const fm = meta.list!.filters.find((x) => x.name === k);
            if (!fm) return;
            const r = cellToCoreFilters(text, fm, parseNum);
            if (!r.ok) { setCellErr((e) => ({ ...e, [k]: t(r.reason === 'op' ? 'grid.filter_bad_op' : 'grid.filter_bad_value') })); return; }
            setCellErr((e) => { const x = { ...e }; delete x[k]; return x; });
            onSearch(listUrl({ ...st, cursor: '', filters: [...st.filters.filter((x) => x.field !== k), ...r.filters] }));
          },
        }}
        onHiddenChange={setGridHidden}
        {...(colReady ? { hiddenColumns: { value: hiddenColumnsOf(colVal, meta.key), onChange: saveCols } } : {})}
        selection={meta.bulk.length > 0 ? { ids: picked, onChange: setPicked, label: (id) => t('list.select_row', { id }) } : undefined}
      />}
      {more !== 'idle' && more !== 'busy' && <div className="bz-state bz-error" role="alert">{more?.message ?? t('list.load_more_failed')}{t('list.load_more_hint')}{more?.code ? <code className="bz-code"> {more.code}</code> : null}</div>}
      {/* [2026-12-09 09:17 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 — dòng "Đang xem X / Y" (Đếm tổng khi bấm) · Mỗi lần tải 25 / 50 / 100 / 200 (URL, về trang đầu) · Tải thêm · Về đầu (khi đã tải quá một trang). Giữ con trỏ, không số trang. */}
      {state === 'ready' && <div className="bz-list-foot" role="group" aria-label={t('list.paging')}>
        <span className="bz-viewing" role="status" data-total={total ?? ''}>{total === null ? t('list.viewing', { n: num(rows!.length, { locale: intlLocale(locale) }) }) : t('list.viewing_of', { n: num(rows!.length, { locale: intlLocale(locale) }), total: num(total, { locale: intlLocale(locale) }) })}</span>
        {total === null && <button type="button" className="bz-count-btn" data-act="count" disabled={counting === 'busy'} aria-busy={counting === 'busy'} onClick={count}>{counting === 'busy' ? t('list.counting') : t('list.count_total')}</button>}
        {counting !== 'idle' && counting !== 'busy' && <span className="bz-count-err" role="alert">{t('list.count_failed', { message: counting?.message ?? '' })}{counting?.code ? <code className="bz-code"> {counting.code}</code> : null}</span>}
        {next && <button type="button" className="bz-more" disabled={more === 'busy'} aria-busy={more === 'busy'} onClick={loadMore}>{more === 'busy' ? t('list.loading_more') : t('list.load_more')}</button>}
        <label className="bz-page-size">{t('list.page_size')}<select value={size} onChange={(e) => onSearch(listUrl({ ...st, limit: Number(e.target.value), cursor: '' }))}>{PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        {rows!.length > size && <button type="button" className="bz-top" data-act="top" onClick={() => { setTick((n) => n + 1); if (typeof window !== 'undefined') window.scrollTo({ top: 0 }); }}>{t('list.to_top')}</button>}
      </div>}
    </section>
  );
}

// [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — ô chọn tham chiếu (kind ref, PHASE-005 · 40 §2b): tải LƯỜI khi mở, gọi ref.list với q + cursor (quyền do action kiểm), "Tải thêm" theo con trỏ.
//   Không tải cả bảng; không tự kiểm quyền — FORBIDDEN của máy chủ hiện thành câu báo trong ô.
/**
 * Reference picker that lazily calls the target's `list` action with search and cursor when opened, with "load more"; server permission errors show inside the box.
 * @bizcity-role UIX DAT
 */
export function RefPicker({ id, target: ref, value, call, disabled, onChange, initialOptions }: {
  id?: string; /** ref của trường (không dùng tên prop 'ref' — React giữ riêng). */ target: RefMeta; value: unknown; call: Call; disabled?: boolean; onChange: (v: string) => void;
  /** Danh sách sẵn (render máy chủ / test); có thì ô mở sẵn. */ initialOptions?: Record<string, unknown>[];
}): ReactElement {
  const { t } = useT();
  const [open, setOpen] = useState(!!initialOptions);
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(initialOptions ?? null);
  const [next, setNext] = useState<string | null>(null);
  const [err, setErr] = useState<Err>(null);
  const load = (query: string, cursor?: string) => {
    setErr(null);
    call(ref.list, { ...(query ? { q: query } : {}), ...(cursor ? { cursor } : {}) }).then((r) => {
      const data: Record<string, unknown>[] = r?.data ?? [];
      setRows((old) => (cursor && old ? [...old, ...data] : data)); setNext(r?.meta?.nextCursor ?? null);
    }, setErr);
  };
  const label = (r: Record<string, unknown>) => String(r[ref.display] ?? r[ref.value] ?? '');
  return (
    <div className={`bz-ref${open ? ' bz-open' : ''}`}>
      <div className="bz-ref-value">
        <span>{value ? <RefLabel target={ref} id={String(value)} call={call} /> : <span className="bz-hint">{t('ref.none')}</span>}</span>
        {!disabled && <button type="button" id={id} aria-expanded={open} onClick={() => { const o = !open; setOpen(o); if (o && !rows) load(q); }}>{t('ref.pick')}</button>}
      </div>
      {open && !disabled && (
        <div className="bz-ref-pop" role="listbox" aria-label={t('ref.pick_entity', { entity: ref.entity })}>
          <input type="search" className="bz-search" placeholder={t('common.search')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); load(q); } }} />
          {err ? <div className="bz-state bz-error" role="alert">{err.code === 'FORBIDDEN' ? t('ref.forbidden', { entity: ref.entity }) : err.message ?? t('ref.load_failed')}</div>
            : rows === null ? <div className="bz-state bz-loading" role="status">{t('state.loading')}</div>
            : rows.length === 0 ? <div className="bz-state bz-empty">{t('ref.no_results')}</div>
            : <ul>{rows.map((r) => {
                const v = String(r[ref.value] ?? '');
                return <li key={v} role="option" aria-selected={v === String(value ?? '')}><button type="button" onClick={() => { onChange(v); setOpen(false); }}>{label(r)}</button></li>;
              })}</ul>}
          {next && <button type="button" className="bz-more" onClick={() => load(q, next)}>{t('list.load_more')}</button>}
        </div>
      )}
    </div>
  );
}

// [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — nhãn của một tham chiếu: đọc qua ref.get (quyền do action kiểm); chưa đọc xong / lỗi ⇒ hiện mã
/**
 * Render the display label of a referenced record read via the target's `get` action, falling back to the raw id while loading or on error.
 * @bizcity-role UIX DAT
 */
export function RefLabel({ target: ref, id, call, initial }: { target: RefMeta; id: string; call: Call; initial?: string }): ReactElement {
  const [text, setText] = useState<string | null>(initial ?? null);
  useEffect(() => {
    if (initial !== undefined) return;
    let live = true;
    call(ref.get, { id }).then((r) => { const row = r?.data ?? r; if (live) setText(String(row?.[ref.display] ?? id)); }, () => { if (live) setText(id); });
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="bz-ref-label" title={id}>{text ?? id}</span>;
}

function Input({ f, value, onChange, call }: { f: FieldMeta; value: unknown; onChange: (v: unknown) => void; call: Call }): ReactElement {
  // [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — loại ô theo sổ kiểu trường; số / tiền là ô chữ inputMode=decimal, gửi CHUỖI (không type=number làm tròn)
  const kind = fieldKind(f.kind).input;
  // [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — ô chỉ đọc / bị che (máy chủ tính theo người xem): khoá, không gửi lại khi lưu (formInput)
  const ro = !!(f.readOnly || f.masked);
  if (kind === 'ref' && f.ref) return <RefPicker id={`bz-f-${f.name}`} target={f.ref} value={value} call={call} disabled={ro} onChange={onChange} />;
  // [2026-11-30 09:12 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-13 — ô chọn hiện nhãn, giá trị vẫn là mã
  if (kind === 'select') return <select id={`bz-f-${f.name}`} disabled={ro} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}><option value="" />{f.values!.map((v) => <option key={v} value={v}>{labelOf(v, f.valueLabels)}</option>)}</select>;
  if (kind === 'checkbox') return <input id={`bz-f-${f.name}`} type="checkbox" disabled={ro} checked={!!value} onChange={(e) => onChange(e.target.checked)} />;
  if (kind === 'decimal') return <input id={`bz-f-${f.name}`} type="text" inputMode="decimal" autoComplete="off" readOnly={ro} value={value == null ? '' : String(value)} onChange={(e) => onChange(e.target.value)} />;
  return <input id={`bz-f-${f.name}`} type={kind === 'date' ? 'date' : 'text'} readOnly={ro} value={value == null ? '' : String(value)} maxLength={f.max} onChange={(e) => onChange(e.target.value)} />;
}

/**
 * Props of `FormSheet`: screen `meta`, `call`, `mode` (`create` / `edit`), record `id`, initial values, done / close callbacks and preloaded extension values.
 * @bizcity-role CTR UIX
 */
export interface FormProps {
  meta: ScreenMeta; call: Call; mode: 'create' | 'edit'; id?: string; initialValues?: Record<string, unknown>;
  onDone?: (row: Record<string, unknown>) => void; onClose?: () => void;
  // [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — "Thông tin thêm" đã đọc (form sửa): giá trị + ô bị che, hoặc lỗi đọc (nhóm báo lỗi, phần chính vẫn sửa được)
  initialExt?: { values: Record<string, unknown>; masked: string[] } | { error: Err };
}
/**
 * Create / edit form sheet built from `meta.form.fields`, with validation errors per field and an optional extension group saved after the main record.
 * @bizcity-role UIX
 */
export function FormSheet({ meta, call, mode, id, initialValues, onDone, onClose, initialExt }: FormProps): ReactElement {
  const { t } = useT();
  const fields = meta.form?.fields ?? [];
  const defaults = Object.fromEntries(fields.filter((f) => f.default !== undefined).map((f) => [f.name, f.default]));
  const [values, setValues] = useState<Record<string, unknown>>({ ...defaults, ...initialValues });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — nhóm "Thông tin thêm · <app>" (e1): một nút Lưu (Q-E-1) — lưu bản ghi, rồi lưu phần mở rộng (bậc đơn vị).
  //   Bước 2 lỗi ⇒ sheet vẫn mở, câu nói rõ đã lưu bản ghi; bấm Lưu lại CHỈ lưu phần mở rộng (không tạo bản ghi lần nữa). Chỉ gửi ô đã đổi, không gửi ô bị che.
  const ext = extInfo(meta);
  const extBase = initialExt && 'values' in initialExt ? initialExt : { values: {}, masked: [] as string[] };
  const extReadErr = initialExt && 'error' in initialExt ? initialExt.error : null;
  const [extVals, setExtVals] = useState<Record<string, unknown>>(extBase.values);
  const [extErrors, setExtErrors] = useState<Record<string, string>>({});
  const [extNote, setExtNote] = useState<string | null>(null);
  const [saved, setSaved] = useState<Record<string, unknown> | null>(null);
  const action = meta.actions.find((a) => a.verb === (mode === 'create' ? 'create' : 'update'));
  const title = t(mode === 'create' ? 'form.title_create' : 'form.title_edit', { label: meta.label.toLowerCase() });
  const saveExt = (row: Record<string, unknown>) => {
    const diff = ext && !extReadErr ? extChanged(extBase.values, extVals, extBase.masked) : {};
    if (!ext || !Object.keys(diff).length) { setBusy(false); onDone?.(row); return; }
    const recId = String(mode === 'edit' ? id : row.id);
    const norm = formInput(ext.fields.filter((f) => f.name in diff), diff);
    call(ext.set, { id: recId, values: Object.fromEntries(Object.keys(diff).map((k) => [k, diff[k] === null ? null : norm[k] ?? diff[k]])), scope: { type: 'tenant' } })
      .then(() => { setBusy(false); onDone?.(row); }, (e) => { setBusy(false); setSaved(row); setExtErrors(serverErrors(e ?? {}, t)); setExtNote(extSaveError(meta.label.toLowerCase(), e, t)); });
  };
  const submit = () => {
    const local = validateForm(fields, values, t);
    const extLocal = ext ? validateForm(ext.fields.filter((f) => !extBase.masked.includes(f.name)), extVals, t) : {};
    setErrors(local); setExtErrors(extLocal);
    if (Object.keys(local).length || Object.keys(extLocal).length || !action) return;
    setBusy(true); setExtNote(null);
    if (saved) { saveExt(saved); return; } // bản ghi đã lưu ở lần trước: chỉ lưu lại phần mở rộng
    // [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — bỏ ô chỉ đọc / bị che khỏi đầu vào (gửi lại giá trị đã che ⇒ máy chủ từ chối cả lệnh FORBIDDEN; ô chỉ đọc không có quyền ghi)
    const input = formInput(fields, values);
    call(action.id, mode === 'edit' ? { ...input, id } : input).then((r) => saveExt(r ?? {}), (e) => { setBusy(false); setErrors(serverErrors(e ?? {}, t)); });
  };
  return (
    <SheetFrame onClose={() => onClose?.()} busy={busy}>
    <aside className="bz-sheet" role="dialog" aria-modal="true" aria-label={title}>
      <header><h2>{title}</h2><span className="bz-hint">{t('common.esc_hint')}</span></header>
      {!action && <div className="bz-state bz-forbidden" role="alert">{t(mode === 'create' ? 'form.forbidden_create' : 'form.forbidden_edit')}</div>}
      {errors._form && <div className="bz-state bz-error" role="alert">{errors._form}</div>}
      <div className="bz-fields">{fields.map((f) => (
        <div key={f.name} className={`bz-field${errors[f.name] ? ' bz-invalid' : ''}`}>
          <label htmlFor={`bz-f-${f.name}`}>{f.label}{f.required && !f.readOnly ? ' *' : ''}{f.masked ? <span className="bz-hint">{t('field.masked')}</span> : f.readOnly ? <span className="bz-hint">{t('field.read_only')}</span> : null}</label>
          <Input f={f} value={values[f.name]} call={call} onChange={(v) => setValues({ ...values, [f.name]: v })} />
          {errors[f.name] && <p className="bz-field-error" role="alert">{errors[f.name]}</p>}
        </div>
      ))}</div>
      {ext && <div className="bz-ext" role="group" aria-label={t('ext.group_label', { app: ext.app })}>
        <h3>{t('ext.title')} <span className="bz-ext-app">{ext.app}</span><small>{t('ext.declared_by', { app: ext.app })}</small></h3>
        {extReadErr ? <div className="bz-state bz-error" role="alert">{extReadErr.code === 'FORBIDDEN' ? t('ext.forbidden') : t('ext.read_failed_hint', { message: extReadErr.message ?? t('ext.read_failed') })}</div>
          : <div className="bz-fields">{ext.fields.map((f) => {
            const fm = { ...f, ...(extBase.masked.includes(f.name) ? { masked: true } : {}) } as FieldMeta;
            return <div key={f.name} className={`bz-field${extErrors[f.name] ? ' bz-invalid' : ''}`}>
              <label htmlFor={`bz-f-${f.name}`}>{f.label}{fm.masked ? <span className="bz-hint">{t('field.masked')}</span> : null}</label>
              <Input f={fm} value={extVals[f.name]} call={call} onChange={(v) => setExtVals({ ...extVals, [f.name]: v })} />
              {extErrors[f.name] && <p className="bz-field-error" role="alert">{extErrors[f.name]}</p>}
            </div>;
          })}</div>}
        {extNote && <div className="bz-state bz-error" role="alert">{extNote}</div>}
      </div>}
      <Slot name={slotId('form', meta.key, 'after-fields')} ctx={{ call, screen: meta, record: values }} />
      {/* [2026-12-09 09:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2b — nút chân sheet là ui-kit Btn (busy ⇒ khoá + aria-busy như mọi nút ui-kit); giữ lớp bz-primary để màn trông như cũ khi không nạp UiKitStyles (L-99) */}
      <footer><Btn onClick={() => onClose?.()}>{t('common.cancel')}</Btn><Btn tone="primary" className="bz-primary" busy={busy} disabled={!action} onClick={submit}>{title}</Btn></footer>
    </aside>
    </SheetFrame>
  );
}

// [2026-12-08 09:51 PM Johnny Chu - Chu Hoàng Anh] S003-15a — initialArchiveConfirm: mở sẵn hộp xác nhận lưu trữ (render máy chủ / test)
/**
 * Props of `DetailScreen`: screen `meta`, `call`, record `id`, optional initial record or error, initial activities, `onEdit` and a preopened archive confirm.
 * @bizcity-role CTR UIX
 */
export interface DetailProps { meta: ScreenMeta; call: Call; id: string; initial?: Record<string, unknown> | { error: Err }; initialActivities?: EntityActivity[]; onEdit?: () => void; initialArchiveConfirm?: boolean }
/**
 * Record detail screen: fields, row actions, archive (with confirmation) / restore, extension section and activity feed; reloads the record after each action.
 * @bizcity-role UIX DOC
 */
export function DetailScreen({ meta, call, id, initial, initialActivities, onEdit, initialArchiveConfirm }: DetailProps): ReactElement {
  const { t } = useT();
  const [row, setRow] = useState<Record<string, unknown> | null>(initial && !('error' in initial) ? initial : null);
  const [error, setError] = useState<Err>(initial && 'error' in initial ? (initial.error as Err) : null);
  // [2026-11-30 08:33 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-27 / L-34 — khoá nút khi đang chạy; chạy xong ĐỌC LẠI bản ghi (đầu ra action không phải bản ghi, vd Duyệt trả { id, trang_thai })
  const [busy, setBusy] = useState<string | null>(null);
  const [actErr, setActErr] = useState<Err>(null);
  // [2026-12-08 09:51 PM Johnny Chu - Chu Hoàng Anh] S003-15a — Lưu trữ (hỏi xác nhận, nói hệ quả) / Khôi phục (một bấm): gửi { id, restore }, xong ĐỌC LẠI bản ghi + tải lại Hoạt động;
  //   lỗi ⇒ câu riêng + cách sửa (vùng chữ archive), không mất bản ghi đang xem. Trước đây nút archive chạy thẳng không hỏi và không có Khôi phục.
  const [archAsk, setArchAsk] = useState(!!initialArchiveConfirm);
  const [archNote, setArchNote] = useState<{ text: string; hint?: string; bad: boolean } | null>(null);
  const [actTick, setActTick] = useState(0);
  const archive = (verb: ArchiveVerb) => {
    const a = archiveActionOf(meta);
    if (!a || busy) return;
    setBusy(a.id); setArchNote(null); setActErr(null);
    runArchive(call, a.id, id, verb, t).then(async (r) => {
      if (!r.ok) { setArchNote({ text: r.problem.message, ...(r.problem.hint ? { hint: r.problem.hint } : {}), bad: true }); setBusy(null); return; }
      try { setRow(await call(meta.detail!.action, { id })); } catch { setRow((old) => (old ? { ...old, archived: r.archived } : old)); }
      setArchAsk(false); setBusy(null); setActTick((n) => n + 1);
      setArchNote({ text: t(r.archived ? 'archive.done_archived' : 'archive.done_restored'), bad: false });
    });
  };
  const act = (actionId: string) => {
    setBusy(actionId); setActErr(null);
    call(actionId, { id }).then(() => call(meta.detail!.action, { id })).then((r) => { setRow(r); setBusy(null); }, (e) => { setActErr(e); setBusy(null); });
  };
  useEffect(() => {
    if (initial) return;
    let live = true;
    call(meta.detail!.action, { id }).then((r) => { if (live) setRow(r); }, (e) => { if (live) setError(e); });
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = viewState({ rows: row ? [row] : null, error });
  if (state !== 'ready') return <StateBox state={state} error={error} />;
  const edit = meta.actions.find((a) => a.verb === 'update');
  const archVerb = archiveVerbFor(meta, row);
  const fields = meta.form?.fields ?? meta.list?.columns.map((c) => ({ name: c.name, label: c.label, kind: c.type as FieldMeta['kind'], required: false })) ?? [];
  return (
    <section className="bz-detail" aria-label={`${meta.label} ${id}`}>
      <header><h1>{String(row!.code ?? row!.name ?? id)}</h1>{row!.archived ? <span className="bz-badge">{t('detail.archived')}</span> : null}
        {edit && !row!.archived && <button type="button" onClick={() => onEdit?.()}>{edit.label}</button>}
        {meta.actions.filter((a) => !['create', 'update', 'archive'].includes(a.verb)).map((a) => <button key={a.id} type="button" disabled={busy !== null} aria-busy={busy === a.id} onClick={() => act(a.id)}>{a.label}</button>)}
        {archVerb === 'archive' && <button type="button" data-act="archive" disabled={busy !== null} onClick={() => { setArchNote(null); setArchAsk(true); }}>{t('archive.archive')}</button>}
        {archVerb === 'restore' && <button type="button" data-act="restore" disabled={busy !== null} aria-busy={busy !== null} onClick={() => archive('restore')}>{t('archive.restore')}</button>}
        <Slot name={slotId('detail', meta.key, 'header-trailing')} ctx={{ call, screen: meta, record: row! }} />
      </header>
      {archNote && <div className={`bz-state ${archNote.bad ? 'bz-error' : 'bz-ok'}`} role={archNote.bad ? 'alert' : 'status'} data-note="archive">{archNote.text}{archNote.hint ? ` ${archNote.hint}` : ''}</div>}
      <Confirm open={archAsk && archVerb === 'archive'} title={t('archive.confirm_title', { label: meta.label.toLowerCase(), name: recordName(row, id) })}
        consequence={t('archive.consequence', { label: meta.label.toLowerCase() })} confirmLabel={t('archive.archive_now')} busy={busy !== null}
        onConfirm={() => archive('archive')} onCancel={() => setArchAsk(false)} />
      {actErr && <StateBox state="error" error={actErr} />}
      <dl className="bz-info">{fields.map((f) => <div key={f.name}><dt>{f.label}</dt><dd>{(f as FieldMeta).ref && row![f.name] ? <RefLabel target={(f as FieldMeta).ref!} id={String(row![f.name])} call={call} /> : (f as FieldMeta).valueLabels ? labelOf(row![f.name], (f as FieldMeta).valueLabels) : show(row![f.name], f.kind, (f as FieldMeta).scale, t)}</dd></div>)}</dl>
      {/* [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — mục "Thông tin thêm" (e2 / e3); màn không có phần mở rộng ⇒ không có mục */}
      {extInfo(meta) && <ExtensionSection meta={meta} call={call} id={id} />}
      <Slot name={slotId('detail', meta.key, 'after-info')} ctx={{ call, screen: meta, record: row! }} />
      {meta.detail?.activities && meta.detail.activityList && <EntityActivities key={actTick} meta={meta} call={call} id={id} initial={actTick === 0 ? initialActivities : undefined} />}
    </section>
  );
}

// [2026-11-30 10:26 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-37 — form sửa: đọc bản ghi qua detail.action rồi mới vẽ FormSheet với giá trị hiện có; bốn trạng thái khi đang đọc / lỗi
/**
 * Load a record (and its extension values) via the detail action, then render `FormSheet` in edit mode with the current values, showing loading / error states meanwhile.
 * @bizcity-role UIX
 */
export function EditForm({ meta, call, id, initial, onClose, onDone }: { meta: ScreenMeta; call: Call; id: string; initial?: Record<string, unknown>; onClose?: () => void; onDone?: (row: Record<string, unknown>) => void }): ReactElement {
  const { t } = useT();
  const [row, setRow] = useState<Record<string, unknown> | null>(initial ?? null);
  const [error, setError] = useState<Err>(null);
  // [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — đọc "Thông tin thêm" song song với bản ghi; lỗi đọc phần này không chặn sửa phần chính
  const ext = extInfo(meta);
  const [extRes, setExtRes] = useState<FormProps['initialExt'] | null>(ext ? null : { values: {}, masked: [] });
  useEffect(() => {
    let live = true;
    if (!initial) call(meta.detail!.action, { id }).then((r) => { if (live) setRow(r); }, (e) => { if (live) setError(e); });
    if (ext) call(ext.get, { id }).then((r) => { if (live) setExtRes(extInitial(r?.values)); }, (e) => { if (live) setExtRes({ error: e ?? { message: t('common.read_failed') } }); });
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = viewState({ rows: row && extRes ? [row] : null, error });
  if (state !== 'ready') return <StateBox state={state} error={error} />;
  const fields = meta.form?.fields ?? [];
  const values = Object.fromEntries(fields.filter((f) => row![f.name] !== undefined && row![f.name] !== null).map((f) => [f.name, row![f.name]]));
  return <FormSheet meta={meta} call={call} mode="edit" id={id} initialValues={values} onClose={onClose} onDone={onDone} {...(ext && extRes ? { initialExt: extRes } : {})} />;
}

/**
 * Tuyến của một màn — app giữ trên URL (R-ROUTE): view + id + chuỗi lọc danh sách.
 * @bizcity-role CTR UIX
 */
// [2026-12-02 04:16 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-115 — `search`: chuỗi query KHÔNG kèm "?" đầu (vd "q=x&f.loai.in=xe"); app tự đặt "?" khi dựng URL
export interface ScreenRoute { view: 'list' | 'form' | 'detail'; id?: string; search?: string }
// [2026-12-02 06:42 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — viewsKey chuyển xuống ListScreen (bộ lọc đã lưu theo người)
// [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 — columnsKey đi cùng viewsKey xuống ListScreen
/**
 * Render the list, detail or form view of a screen from `route`, opening forms as sheets over the list or detail and reporting navigation via `onRoute`.
 * @bizcity-role UIX RNT
 */
export function ScreenRenderer({ meta, call, route, onRoute, viewsKey, columnsKey }: { meta: ScreenMeta; call: Call; route: ScreenRoute; onRoute: (r: ScreenRoute) => void; viewsKey?: string; columnsKey?: string }): ReactElement {
  const back = () => onRoute({ view: 'list', search: route.search ?? '' });
  const list = () => <ListScreen meta={meta} call={call} search={route.search ?? ''} onSearch={(s) => onRoute({ view: 'list', search: s.replace(/^\?/, '') })}
    onOpen={meta.detail ? (id) => onRoute({ view: 'detail', id, search: route.search }) : undefined} onCreate={() => onRoute({ view: 'form', search: route.search })} {...(viewsKey ? { viewsKey } : {})} {...(columnsKey ? { columnsKey } : {})} />;
  if (route.view === 'form' && meta.form) {
    const done = (r: Record<string, unknown>) => onRoute({ view: 'detail', id: String(r.id ?? route.id), search: route.search });
    // [2026-12-04 12:11 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 — form mở thành SHEET trên màn đang xem: thêm ⇒ danh sách ở dưới; sửa ⇒ chi tiết ở dưới, Huỷ quay về chi tiết
    const edit = !!(route.id && meta.detail);
    const toDetail = () => onRoute({ view: 'detail', id: route.id!, search: route.search });
    // [2026-11-30 10:26 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-37 — form SỬA phải nạp bản ghi trước (trước: mở form trống ⇒ phải gõ lại mọi trường bắt buộc)
    const sheet = edit ? <EditForm meta={meta} call={call} id={route.id!} onClose={toDetail} onDone={done} />
      : <FormSheet meta={meta} call={call} mode={route.id ? 'edit' : 'create'} id={route.id} onClose={back} onDone={done} />;
    const under = edit ? <DetailScreen meta={meta} call={call} id={route.id!} onEdit={() => undefined} /> : meta.list ? list() : null;
    return <>{under}{sheet}</>;
  }
  if (route.view === 'detail' && meta.detail?.document && route.id) return <DocumentDetail meta={meta} call={call} docRef={route.id} />;
  if (route.view === 'detail' && meta.detail && route.id) return <DetailScreen meta={meta} call={call} id={route.id} onEdit={() => onRoute({ view: 'form', id: route.id, search: route.search })} />;
  // [2026-12-02 04:16 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-115 — ScreenRoute.search KHÔNG có "?" đầu (listUrl trả "?…"); trước đây app ghép thêm "?" ⇒ "??…" ⇒ mọi tìm / lọc / sắp bị rơi khi đọc lại URL
  return list();
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-F3-3 — chi tiết chứng từ (ảnh "DB-2026-0142"): số + nhãn trạng thái + phiên bản @n, nút workflow
// NGƯỜI GỌI được phép (máy chủ tính bằng workflow.allowed), lý do nhập ngay trên màn (không window.prompt), Thông tin, Chuỗi chứng từ, Hoạt động + ghi chú.
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Data of a document detail view: header (number, date, status, version, total), status label, allowed transitions, activities, document chain and `canNote`.
 * @bizcity-role CTR DOC
 */
export interface DocumentDetailData {
  header: { docRef: string; docNo: string; date: string | null; title: string; partnerRef: string; status: string; version: number; total: number; currency: string; createdBy: string; createdByName?: string | null; archived: boolean };
  statusLabel: string;
  transitions: { verb: string; title: string; requiresReason: boolean }[];
  activities: { kind: string; from: string | null; to: string | null; reason: string; body: string; actor: string; actorName?: string | null; at: string }[];
  chain: { from: string; to: string; role: string }[];
  canNote: boolean;
}
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — tên loại hoạt động chứng từ là khoá `doc.act.*`
const ACT_KINDS = new Set(['create', 'transition', 'note', 'meta', 'archive', 'restore', 'system']);
/**
 * Document detail screen showing header, status and version, workflow transition buttons allowed by the server (with inline reason input), document chain and activity.
 * @bizcity-role UIX DOC
 */
export function DocumentDetail({ meta, call, docRef, initial }: { meta: ScreenMeta; call: Call; docRef: string; initial?: DocumentDetailData | { error: Err } }): ReactElement {
  const { t } = useT();
  const [d, setD] = useState<DocumentDetailData | null>(initial && !('error' in initial) ? initial : null);
  const [error, setError] = useState<Err>(initial && 'error' in initial ? initial.error : null);
  const [asking, setAsking] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const doc = meta.detail!.document!;
  const label = (s: string | null) => (s ? doc.states[s]?.label ?? s : '');
  const load = () => call(meta.detail!.action, { docRef }).then((r) => { setD(r); setError(null); }, setError);
  useEffect(() => { if (!initial) void load(); }, [docRef]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = viewState({ rows: d ? [d] : null, error: d ? null : error });
  if (state !== 'ready') return <StateBox state={state} error={error} />;
  const h = d!.header;
  const go = (verb: string, why?: string) => call(doc.transition, { docRef, verb, ...(why ? { reason: why } : {}) }).then(() => { setAsking(null); setReason(''); return load(); }, setError);
  return (
    <section className="bz-detail bz-document" aria-label={`${meta.label} ${h.docNo}`}>
      <header>
        <h1>{h.docNo}</h1>
        <span className={`bz-status bz-status-${doc.states[h.status]?.group ?? 'other'}`}>{d!.statusLabel}</span>
        <span className="bz-version">{t('doc.version', { version: h.version })}</span>
        {h.archived ? <span className="bz-badge">{t('detail.archived')}</span> : null}
        <span className="bz-actions">{d!.transitions.map((tr) => (
          <button key={tr.verb} type="button" className={tr.verb === d!.transitions[d!.transitions.length - 1]!.verb ? 'bz-primary' : undefined}
            onClick={() => (tr.requiresReason ? setAsking(tr.verb) : void go(tr.verb))}>{tr.title}</button>
        ))}</span>
      </header>
      {error && <div className="bz-state bz-error" role="alert">{error.message}</div>}
      {asking && (
        <div className="bz-reason" role="dialog" aria-label={t('doc.reason_dialog')}>
          <label htmlFor="bz-reason">{t('doc.reason_label')}</label>
          <textarea id="bz-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          <button type="button" onClick={() => { setAsking(null); setReason(''); }}>{t('common.cancel')}</button>
          <button type="button" className="bz-primary" disabled={!reason.trim()} onClick={() => void go(asking, reason.trim())}>{d!.transitions.find((tr) => tr.verb === asking)?.title}</button>
        </div>
      )}
      <dl className="bz-info">
        <div><dt>{t('doc.date')}</dt><dd>{h.date ?? ''}</dd></div>
        <div><dt>{t('doc.title')}</dt><dd>{h.title}</dd></div>
        <div><dt>{t('doc.partner')}</dt><dd>{h.partnerRef}</dd></div>
        <div><dt>{t('doc.total')}</dt><dd>{show(h.total, 'money')} {h.currency}</dd></div>
        <div><dt>{t('doc.created_by')}</dt><dd>{actorLabel(h.createdBy, h.createdByName ?? null, t)}</dd></div>
      </dl>
      <section className="bz-chain" aria-label={t('doc.chain')}>
        <h2>{t('doc.chain')}</h2>
        {d!.chain.length === 0 ? <p className="bz-empty">{t('doc.chain_empty')}</p>
          : <ol>{d!.chain.map((l, i) => <li key={i}><span className={l.from === docRef ? 'bz-current' : undefined}>{l.from}</span> <span className="bz-role">{l.role} →</span> <span className={l.to === docRef ? 'bz-current' : undefined}>{l.to}</span></li>)}</ol>}
      </section>
      {meta.detail!.activities && (
        <ActivityFeed
          items={d!.activities.map((a) => ({
            kind: a.kind, title: ACT_KINDS.has(a.kind) ? t(`doc.act.${a.kind}`) : a.kind, actor: a.actor, actorName: a.actorName ?? null, at: a.at,
            text: `${a.kind === 'transition' ? ` ${label(a.from)} ⇒ ${label(a.to)}` : ''}${a.body ? `: ${a.body}` : ''}${a.reason ? t('doc.reason_suffix', { reason: a.reason }) : ''}`,
          }))}
          canNote={d!.canNote} error={null}
          onNote={(body) => call(doc.note, { docRef, body }).then(() => load())} />
      )}
    </section>
  );
}

// [2026-11-29 02:48 PM Johnny Chu - Chu Hoàng Anh] S005-F7-1 — khối Hoạt động cho mọi thực thể (entity_activities): tạo / sửa (trường đổi trước ⇒ sau) /
// lưu trữ / khôi phục / ghi chú; ô ghi chú chỉ khi metadata có action note (máy chủ đã lọc quyền).
/**
 * One activity entry of an entity (create, update, archive, restore, note, system) with body, data, actor and timestamp.
 * @bizcity-role CTR UIX
 */
export interface EntityActivity { kind: string; body: string; data: Record<string, unknown>; actor: string; actorName?: string | null; at: string }
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — tên loại hoạt động là khoá `activity.kind.*`; taskLine nhận `t` tuỳ chọn (mặc định tiếng Việt)
const ENT_KINDS = new Set(['create', 'update', 'archive', 'restore', 'note', 'system']);
// [2026-11-29 03:06 PM Johnny Chu - Chu Hoàng Anh] S005-F7-2 — dòng việc trong Hoạt động (ảnh: "Việc: Gọi xác nhận địa chỉ giao — giao Hùng · hạn 29/11")
/**
 * Return the localized activity line for a task event (`task.created`, `task.done`, `task.cancelled`), or an empty string for other data.
 * @bizcity-role UIX
 */
export function taskLine(d: Record<string, unknown>, t: ShellT = shellT): string {
  if (d.event === 'task.created') return `${t('task.line_created', { title: String(d.title), assignee: String(d.assignee) })}${d.due ? t('task.line_due', { due: String(d.due) }) : ''}`;
  if (d.event === 'task.done') return t('task.line_done', { title: String(d.title) });
  if (d.event === 'task.cancelled') return t('task.line_cancelled', { title: String(d.title) });
  return '';
}
// [2026-12-04 06:09 PM Johnny Chu - Chu Hoàng Anh] DX-UI-DETAIL — chủ báo 2026-12-04 "View framework có vẻ chưa chuẩn hoá" (ảnh khối Hoạt động: ô ghi chú thô, nút lệch,
//   danh sách đánh số, "user:1", giờ UTC). MỘT khối ActivityFeed cho chi tiết bản ghi + chứng từ: thẻ có viền như .bz-info, ô ghi chú kiểu ô nhập chuẩn + nút Gửi
//   (màu chính, Ctrl+Enter) bên phải + đếm ký tự, dòng thời gian (chấm theo loại, không số thứ tự), tên người (actorName của lõi) và giờ ĐỊA PHƯƠNG dd/mm/yyyy HH:mm.
/**
 * Format an ISO timestamp as local `dd/mm/yyyy HH:mm`; return the input unchanged when it is not a valid date.
 * @bizcity-role FND UIX
 */
export function activityTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // vi-VN của Intl in "18:15 04/12/2026" (giờ trước) ⇒ lấy từng phần theo giờ máy người xem rồi ghép một dạng cố định cho cả hai ngôn ngữ
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
/**
 * Return a display name for an activity actor: the given name, a localized "system" label, a "user #id" label for `user:<n>`, or the raw actor.
 * @bizcity-role UIX
 */
export function actorLabel(actor: string, name: string | null, t: ShellT = shellT): string {
  if (name) return name;
  if (actor === 'system') return t('activity.actor_system');
  if (/^user:\d+$/.test(actor)) return t('activity.actor_user', { id: actor.slice(5) });
  return actor;
}
/**
 * Display item of `ActivityFeed`: kind, title, text, actor, actor name and timestamp.
 * @bizcity-role CTR UIX
 */
export interface ActivityItem { kind: string; title: string; text: string; actor: string; actorName: string | null; at: string }
const NOTE_MAX = 2000;
/**
 * Activity timeline card with an optional note box (`canNote`, Ctrl+Enter, character counter) that sends notes through `onNote`.
 * @bizcity-role UIX
 */
export function ActivityFeed({ items, canNote, onNote, error, loading }: { items: ActivityItem[] | null; canNote: boolean; onNote: (body: string) => Promise<unknown>; error: Err; loading?: boolean }): ReactElement {
  const { t } = useT();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<Err>(null);
  const send = () => {
    const body = note.trim();
    if (!body || busy) return;
    setBusy(true);
    void onNote(body).then(() => { setNote(''); setSendError(null); }, setSendError).finally(() => setBusy(false));
  };
  const err = sendError ?? error;
  return (
    <aside className="bz-activities" aria-label={t('activity.title')}>
      <h2>{t('activity.title')}{items && items.length > 0 ? <span className="bz-count">{items.length}</span> : null}</h2>
      {canNote && (
        <form className="bz-note" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <textarea aria-label={t('activity.note_aria')} placeholder={t('activity.note_placeholder')} value={note} maxLength={NOTE_MAX} rows={3}
            onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } }} />
          <div className="bz-note-bar">
            <span className="bz-hint">{t('activity.note_hint', { n: note.length, max: NOTE_MAX })}</span>
            <button type="submit" className="bz-primary" disabled={!note.trim() || busy}>{t('activity.send')}</button>
          </div>
        </form>
      )}
      {err && <div className="bz-state bz-error" role="alert">{err.message}</div>}
      {items === null || loading ? <div className="bz-state bz-loading" role="status">{t('state.loading')}</div>
        : items.length === 0 ? <p className="bz-empty">{t('activity.empty')}</p>
        : <ul className="bz-timeline">{[...items].reverse().map((a, i) => (
          <li key={i} className={`bz-act bz-act-${a.kind}`}>
            <span className="bz-act-dot" aria-hidden="true" />
            <div className="bz-act-body">
              <div className="bz-act-line"><strong>{a.title}</strong>{a.text}</div>
              <div className="bz-meta"><span className="bz-act-who">{actorLabel(a.actor, a.actorName, t)}</span> · <time dateTime={a.at} title={a.at}>{activityTime(a.at)}</time></div>
            </div>
          </li>
        ))}</ul>}
    </aside>
  );
}
/**
 * Load an entity's activities via `meta.detail.activityList` and render them in `ActivityFeed`, describing updates as field before / after changes.
 * @bizcity-role UIX DAT
 */
export function EntityActivities({ meta, call, id, initial }: { meta: ScreenMeta; call: Call; id: string; initial?: EntityActivity[] }): ReactElement {
  const { t } = useT();
  const [list, setList] = useState<EntityActivity[] | null>(initial ?? null);
  const [error, setError] = useState<Err>(null);
  const load = () => call(meta.detail!.activityList!, { id }).then((r) => setList(r?.activities ?? []), setError);
  useEffect(() => { if (!initial) void load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = (f: string) => meta.form?.fields.find((x) => x.name === f)?.label ?? meta.list?.columns.find((c) => c.name === f)?.label ?? f;
  const line = (a: EntityActivity) => {
    if (a.kind === 'note') return `: ${a.body}`;
    const ch = a.data.changed as Record<string, [unknown, unknown]> | undefined;
    if (a.kind === 'update' && ch) return ': ' + Object.entries(ch).map(([f, [b, c]]) => `${label(f)} ${show(b, undefined, undefined, t)} ⇒ ${show(c, undefined, undefined, t)}`).join('; ');
    if (a.kind === 'system') return taskLine(a.data, t);
    return a.data.source === 'import' ? t('activity.imported') : '';
  };
  const items = list === null ? null
    : list.map((a) => ({ kind: a.kind, title: ENT_KINDS.has(a.kind) ? t(`activity.kind.${a.kind}`) : a.kind, text: line(a), actor: a.actor, actorName: a.actorName ?? null, at: a.at }));
  return <ActivityFeed items={items} canNote={!!meta.detail!.note} error={error} onNote={(body) => call(meta.detail!.note!, { id, body }).then(() => load())} />;
}

// [2026-11-29 03:06 PM Johnny Chu - Chu Hoàng Anh] S005-F7-2 — "Việc của tôi" (core.task.mine): quá hạn lên đầu, nút Xong (core.task.complete), mở bản ghi theo ref.
/**
 * One task returned by `core.task.mine`: id, record `ref`, title, assignee, due date, status, creator and `overdue` flag.
 * @bizcity-role CTR UIX
 */
export interface TaskRow { id: string; ref: string; title: string; assignee: string; due: string | null; status: string; createdBy: string; overdue: boolean }
// [2026-12-10 12:04 AM Johnny Chu - Chu Hoàng Anh] S003-9 — nút Xong là Btn (data-act="task-done"); kiểu .bz-tasks/.bz-task ở screen-css
/**
 * "My tasks" list loaded from `core.task.mine`, highlighting overdue tasks, with a Done button (`core.task.complete`) and `onOpen` for the task's record.
 * @bizcity-role UIX DAT
 */
export function MyTasks({ call, initial, onOpen }: { call: Call; initial?: TaskRow[]; onOpen?: (ref: string) => void }): ReactElement {
  const { t } = useT();
  const [tasks, setTasks] = useState<TaskRow[] | null>(initial ?? null);
  const [error, setError] = useState<Err>(null);
  const [cut, setCut] = useState(false);
  const load = () => call('core.task.mine', {}).then((r) => { setTasks(r?.tasks ?? []); setCut(!!r?.truncated); }, setError);
  useEffect(() => { if (!initial) void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const state = viewState({ rows: tasks, error });
  return (
    <section className="bz-tasks" aria-label={t('tasks.title')}>
      <h1>{t('tasks.title')}</h1>
      <StateBox state={state} error={error} empty={t('tasks.empty')} />
      {cut && <p className="bz-meta" role="status">{t('ws.queue_truncated')}</p>}
      {state === 'ready' && <ul>{tasks!.map((task) => (
        <li key={task.id} className={task.overdue ? 'bz-task bz-overdue' : 'bz-task'}>
          <button type="button" className="bz-link" onClick={() => onOpen?.(task.ref)}>{task.title}</button>
          <span className="bz-meta">{task.ref}{task.due ? t('task.line_due', { due: task.due }) : ''}{task.overdue ? t('tasks.overdue') : ''}</span>
          <Btn data-act="task-done" onClick={() => void call('core.task.complete', { id: task.id }).then(load, setError)}>{t('tasks.done')}</Btn>
        </li>
      ))}</ul>}
    </section>
  );
}

// [2026-11-29 06:36 PM Johnny Chu - Chu Hoàng Anh] S005-F7-3 — chuông trên shell (core.notify.mine / core.notify.read): số chưa đọc, danh sách, mở đường dẫn, đánh dấu đã đọc.
/**
 * One notification from `core.notify.mine`: id, source, title, body, link, creation time and `read` flag.
 * @bizcity-role CTR UIX
 */
export interface NotificationItem { id: string; source: string; title: string; body: string | null; link: string | null; createdAt: string; read: boolean }
/**
 * Notification bell showing the unread count and a dropdown list from `core.notify.mine`, marking items read via `core.notify.read` and opening their links.
 * @bizcity-role UIX DAT
 */
export function NotificationBell({ call, initial, open: open0 = false, onOpen }: { call: Call; initial?: { items: NotificationItem[]; unread: number }; open?: boolean; onOpen?: (link: string) => void }): ReactElement {
  const { t } = useT();
  const [data, setData] = useState<{ items: NotificationItem[]; unread: number } | null>(initial ?? null);
  const [open, setOpen] = useState(open0);
  const [error, setError] = useState<Err>(null);
  const load = () => call('core.notify.mine', {}).then((r) => setData({ items: r?.items ?? [], unread: r?.unread ?? 0 }), setError);
  useEffect(() => { if (!initial) void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const unreadIds = (data?.items ?? []).filter((x) => !x.read).map((x) => x.id);
  const read = (ids: string[]) => (ids.length ? call('core.notify.read', { ids }).then(load, setError) : Promise.resolve());
  const state = viewState({ rows: data?.items ?? null, error });
  const n = data?.unread ?? 0;
  return (
    <div className="bz-bell">
      <button type="button" aria-expanded={open} aria-label={n ? t('notify.aria_unread', { count: n }) : t('notify.title')} onClick={() => setOpen(!open)}>
        {t('notify.title')}{n > 0 && <span className="bz-badge">{n > 99 ? '99+' : n}</span>}
      </button>
      {open && (
        <section className="bz-bell-panel" aria-label={t('notify.title')}>
          <StateBox state={state} error={error} empty={t('notify.empty')} />
          {state === 'ready' && <ul>{data!.items.map((x) => (
            <li key={x.id} className={x.read ? 'bz-note' : 'bz-note bz-unread'}>
              <button type="button" className="bz-link" onClick={() => { void read(x.read ? [] : [x.id]); if (x.link) onOpen?.(x.link); }}>{x.title}</button>
              {x.body && <span className="bz-meta"> {x.body}</span>}
              <span className="bz-meta"> · {x.createdAt.slice(0, 16).replace('T', ' ')}</span>
            </li>
          ))}</ul>}
          {unreadIds.length > 0 && <button type="button" onClick={() => void read(unreadIds)}>{t('notify.mark_all')}</button>}
        </section>
      )}
    </div>
  );
}

// [2026-12-02 04:13 PM Johnny Chu - Chu Hoàng Anh] S007-V2-4 — sheet "Tất cả bộ lọc" (mockup f16, chủ duyệt 2026-11-28): một dòng mỗi bộ lọc lõi khai,
//   ô nhập theo kiểu (enum: ô tích theo nhãn · ngày: từ / đến · có / không · số · chữ), phép so chỉ trong ops lõi cho; "Áp dụng" ghi lên URL (thay lịch sử như đổi lọc).
// [2026-12-09 08:17 PM Johnny Chu - Chu Hoàng Anh] S003-15c — `today` (tuỳ chọn) cho ô "Kỳ": mặc định ngày giờ máy lúc mở sheet; test đưa ngày cố định
// [2026-12-09 08:33 PM Johnny Chu - Chu Hoàng Anh] S003-15d — `pinned` ⇒ ngăn cố định bên trái (không lớp phủ, không khoá cuộn, Áp dụng không đóng); `onPin` ⇒ nút "📌 Ghim bên trái" / "Bỏ ghim" (chỉ màn rộng)
// [2026-12-09 10:21 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 — ô nhập giá trị của MỘT dòng lọc, dùng chung cho sheet lọc và ô nổi ở tiêu đề cột (một bộ phép, một cách gõ).
function filterValueInput(r: FilterDraftRow, patch: (p: Partial<FilterDraftRow>) => void, now: Date, t: ShellT, idp = 'bz-flt'): ReactElement {
  const id = `${idp}-${r.name}`;
  if (r.op === 'null') return <select id={id} value={r.value} onChange={(e) => patch({ value: e.target.value })}><option value="">{t('filter.null_any')}</option><option value="true">{t('filter.null_empty')}</option><option value="false">{t('filter.null_has')}</option></select>;
  if (r.values && (r.op === 'in' || r.op === 'nin')) {
    const on = new Set(r.value ? r.value.split(',') : []);
    return <span className="bz-flt-checks" role="group" aria-labelledby={`${id}-l`}>{r.values.map((v) => (
      <label key={v}><input type="checkbox" checked={on.has(v)} onChange={(e) => { const n = new Set(on); if (e.target.checked) n.add(v); else n.delete(v); patch({ value: r.values!.filter((x) => n.has(x)).join(',') }); }} />{labelOf(v, r.valueLabels)}</label>
    ))}</span>;
  }
  if (r.values) return <select id={id} value={r.value} onChange={(e) => patch({ value: e.target.value })}><option value="">{t('filter.null_any')}</option>{r.values.map((v) => <option key={v} value={v}>{labelOf(v, r.valueLabels)}</option>)}</select>;
  if (r.type === 'bool') return <select id={id} value={r.value} onChange={(e) => patch({ value: e.target.value })}><option value="">{t('filter.null_any')}</option><option value="true">{t('common.yes')}</option><option value="false">{t('common.no')}</option></select>;
  const typ = r.type === 'date' ? 'date' : 'text';
  if (r.op === 'between') {
    const [a = '', b = ''] = r.value.split('..');
    // [2026-12-09 08:17 PM Johnny Chu - Chu Hoàng Anh] S003-15c — "Kỳ" đứng trước Từ / Đến: chọn kỳ ⇒ điền hai ngày; gõ tay ⇒ ô tự về "Tuỳ chọn"; "—" ⇒ bỏ lọc ngày
    // [2026-12-09 08:58 PM Johnny Chu - Chu Hoàng Anh] S003-15e — cùng bộ kỳ + chữ period.* với DateRange; "" = "Tuỳ chọn" (rỗng hoặc gõ tay)
    const per = hasPeriod(r) ? draftPreset(r.value, now) : null;
    const perSel = per === null ? null : <select className="bz-flt-period" data-period={per || 'custom'} aria-label={t('filter.period_of', { label: r.label })} value={per}
      onChange={(e) => { const v = draftOfPreset(e.target.value, now); if (v !== null) patch({ value: v }); }}>
      <option value="">{t('period.custom')}</option>{PERIOD_KEYS.map((k) => <option key={k} value={k}>{t(`period.${k.replace(/-/g, '_')}`)}</option>)}
    </select>;
    return <span className="bz-flt-range">{perSel}<input id={id} type={typ} aria-label={t('filter.range_from', { label: r.label })} value={a} onChange={(e) => patch({ value: `${e.target.value}..${b}` })} /><span>–</span>
      <input type={typ} aria-label={t('filter.range_to', { label: r.label })} value={b} onChange={(e) => patch({ value: `${a}..${e.target.value}` })} /></span>;
  }
  return <input id={id} type={typ} inputMode={['number', 'money', 'qty'].includes(r.type) ? 'decimal' : undefined} value={r.value} onChange={(e) => patch({ value: e.target.value })} />;
}

/**
 * Popover that filters a single list column (operator and value), applying or clearing that column's filter in the list state.
 * [2026-12-09 10:21 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 — ô nổi lọc MỘT cột (mở từ nút phễu ở tiêu đề): cùng phép + ô nhập với sheet lọc; Áp dụng / Bỏ lọc cột này ghi URL f.<cột>.<phép>, giữ bộ lọc cột khác.
 * @bizcity-role UIX
 */
export function ColumnFilterPop({ meta, st, field, onApply, onClose, today }: { meta: ScreenMeta; st: ListState; field: string; onApply: (next: ListState) => void; onClose: () => void; today?: Date }): ReactElement | null {
  const { t } = useT();
  const [now] = useState<Date>(() => today ?? new Date());
  const [row, setRow] = useState<FilterDraftRow | undefined>(() => filterDraft(meta, st).find((r) => r.name === field));
  if (!row) return null;
  const patch = (p: Partial<FilterDraftRow>) => setRow((r) => (r ? { ...r, ...p } : r));
  const apply = (r: FilterDraftRow) => { onApply(applyColumnDraft(st, r)); onClose(); };
  return <div className="bz-flt bz-colflt" data-col={field}>
    <label id={`bz-cflt-${row.name}-l`} htmlFor={`bz-cflt-${row.name}`}><b>{row.label}</b></label>
    <span className="bz-flt-row">
      {row.ops.length > 1 && <select aria-label={t('filter.op_of', { label: row.label })} value={row.op} onChange={(e) => patch({ op: e.target.value, value: '' })}>{row.ops.map((o) => <option key={o} value={o}>{opLabel(o, t)}</option>)}</select>}
      {filterValueInput(row, patch, now, t, 'bz-cflt')}
    </span>
    <footer><Btn size="sm" data-act="clear-col" onClick={() => { onApply(clearColumnFilter(st, field)); onClose(); }}>{t('filter.clear_col')}</Btn><Btn size="sm" onClick={onClose}>{t('common.cancel')}</Btn><Btn size="sm" tone="primary" className="bz-primary" data-act="apply-col" onClick={() => apply(row)}>{t('filter.apply')}</Btn></footer>
  </div>;
}

/**
 * Filter sheet for a list with one operator / value row per filterable field; can be pinned as a side panel via `pinned` / `onPin`.
 * @bizcity-role UIX
 */
// [2026-12-15 03:12 PM Võ Hoàng] PHASE-008 SUC-03 G5 — `resetDraftOnly`: nút Bỏ lọc chỉ đặt lại bản nháp, chưa áp dụng (khớp ngăn lọc của open-ketoan) (đóng góp)
export function FilterSheet({ meta, st, onApply, onClose, today, pinned, onPin, resetDraftOnly }: { meta: ScreenMeta; st: ListState; onApply: (next: ListState) => void; onClose: () => void; today?: Date; pinned?: boolean; onPin?: (pinned: boolean) => void;
  /** Clear resets the draft rows only; nothing is applied until the primary button. */ resetDraftOnly?: boolean }): ReactElement {
  const { t } = useT();
  const [now] = useState<Date>(() => today ?? new Date());
  const [rows, setRows] = useState<FilterDraftRow[]>(() => filterDraft(meta, st));
  const set = (i: number, patch: Partial<FilterDraftRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const valueInput = (r: FilterDraftRow, i: number): ReactElement => filterValueInput(r, (p) => set(i, p), now, t);
  const inner_ = (
    <aside className={`bz-sheet bz-flt${pinned ? ' bz-flt-pinned' : ''}`} {...(pinned ? { role: 'region' } : { role: 'dialog', 'aria-modal': true })} aria-label={t('filter.title')}>
      <header><h2>{t('filter.title')}</h2>{!pinned && <span className="bz-hint">{t('common.esc_hint')}</span>}{onPin && <Btn size="sm" className="bz-flt-pin" data-act={pinned ? 'unpin' : 'pin'} aria-pressed={!!pinned} onClick={() => onPin(!pinned)}>{t(pinned ? 'filter.unpin' : 'filter.pin')}</Btn>}</header>
      <div className="bz-fields">{rows.map((r, i) => (
        <div key={r.name} className="bz-field">
          <label id={`bz-flt-${r.name}-l`} htmlFor={`bz-flt-${r.name}`}>{r.label}</label>
          <span className="bz-flt-row">
            {r.ops.length > 1 && <select aria-label={t('filter.op_of', { label: r.label })} value={r.op} onChange={(e) => set(i, { op: e.target.value, value: '' })}>{r.ops.map((o) => <option key={o} value={o}>{opLabel(o, t)}</option>)}</select>}
            {valueInput(r, i)}
          </span>
        </div>
      ))}</div>
      {/* [2026-12-09 09:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2b — nút đầu / chân sheet lọc là ui-kit Btn */}
      <footer><Btn onClick={() => (resetDraftOnly ? setRows((rs) => rs.map((r) => ({ ...r, value: '' }))) : onApply(applyFilterDraft(st, rows.map((r) => ({ ...r, value: '' })))))}>{t('filter.clear_all')}</Btn>{!pinned && <Btn onClick={onClose}>{t('common.cancel')}</Btn>}<Btn tone="primary" className="bz-primary" onClick={() => onApply(applyFilterDraft(st, rows))}>{t('filter.apply')}</Btn></footer>
    </aside>
  );
  return (
    pinned ? inner_ : (
    <SheetFrame onClose={onClose}>
      {inner_}
    </SheetFrame>
    )
  );
}

// [2026-12-02 06:42 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — "★ Bộ lọc của tôi ▾" + "💾 Lưu bộ lọc" (mockup f1, f16): bộ lọc đã lưu theo NGƯỜI qua core.me.meta.
//   App truyền khoá tuỳ chọn cá nhân đã khai (registerUserMetaKeys, kiểu json). Lõi chưa gắn core.me.meta (NOT_FOUND) ⇒ không vẽ phần "Của tôi"; phần dùng chung: G4 bên dưới.
// [2026-12-22 08:50 AM Võ Hoàng] BL-28 — bộ lọc dùng chung theo vai: ô chọn vai trong khung lưu (app đưa danh sách vai qua SharedRolesProvider), nhãn vai trên danh sách (đóng góp)
/**
 * Role checkboxes shown when saving a shared filter: none ticked = the whole organization. Controlled (`value`, `onChange`).
 * @bizcity-role UIX
 */
export function SharedRolePicker({ roles, value, onChange }: { roles: readonly RoleOption[]; value: readonly string[]; onChange: (next: string[]) => void }): ReactElement {
  const { t } = useT();
  const flip = (key: string) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
  return (
    <fieldset className="bz-views-roles-pick"><legend>{t('views.roles_legend')}</legend>
      {roles.map((r) => <label key={r.key}><input type="checkbox" value={r.key} checked={value.includes(r.key)} onChange={() => flip(r.key)} /> {r.label}</label>)}
      <small className="bz-hint">{t('views.roles_hint')}</small>
    </fieldset>
  );
}

const SharedRolesCtx = createContext<readonly RoleOption[] | undefined>(undefined);
/**
 * Roles offered by every `SavedViews` below it when sharing a filter (app loads its role list once, near the root); none = no role choice.
 * @bizcity-role UIX RNT
 */
export function SharedRolesProvider({ roles, children }: { roles: readonly RoleOption[] | undefined; children?: ReactNode }): ReactElement {
  return <SharedRolesCtx.Provider value={roles}>{children}</SharedRolesCtx.Provider>;
}

/** Vai đang chọn trong khung lưu: danh sách vai của provider, phần thêm vào lời gọi lưu, đặt lại khi mở menu. */
function useRolePick(): { roles: readonly RoleOption[] | undefined; pick: string[]; setPick: (v: string[]) => void; extra: { roles?: string[] } } {
  const roles = useContext(SharedRolesCtx);
  const [pick, setPick] = useState<string[]>([]);
  return { roles, pick, setPick, extra: roles?.length && pick.length ? { roles: pick } : {} };
}

/** Ô chọn vai chỉ khi đang lưu dùng chung, có quyền, và app có đưa vai. */
function SharedRoleChoice({ aud, canShare, rp }: { aud: ViewAudience; canShare: boolean; rp: ReturnType<typeof useRolePick> }): ReactElement | null {
  return aud === 'tenant' && canShare && rp.roles?.length ? <SharedRolePicker roles={rp.roles} value={rp.pick} onChange={rp.setPick} /> : null;
}

/** "Ai thấy" trong khung lưu (Q-V-1: một nút, chọn ở khung lưu; chi nhánh khoá kèm lý do — Q-V-3), rồi ô chọn vai khi lưu dùng chung. */
function AudienceChoice({ mine, aud, setAud, canShare, ready, rp }: { mine: boolean; aud: ViewAudience; setAud: (a: ViewAudience) => void; canShare: boolean; ready: boolean; rp: ReturnType<typeof useRolePick> }): ReactElement {
  const { t } = useT();
  const writeLock = t('views.write_lock'), branchLock = t('views.branch_lock');
  return (<>
    <fieldset className="bz-views-aud"><legend>{t('views.audience')}</legend>
      {mine && <label><input type="radio" name="bz-views-aud" checked={aud === 'me'} onChange={() => setAud('me')} /> {t('views.audience_me')}</label>}
      <label className={canShare ? undefined : 'bz-off'} title={canShare ? undefined : writeLock}><input type="radio" name="bz-views-aud" checked={aud === 'tenant'} disabled={!canShare} onChange={() => setAud('tenant')} /> {t('views.audience_tenant')}{!canShare && <small> — {ready ? writeLock : t('views.shared_unread')}</small>}</label>
      <label className="bz-off" title={branchLock}><input type="radio" name="bz-views-aud" disabled /> {t('views.audience_branch')} <small>— {branchLock}</small></label>
    </fieldset>
    <SharedRoleChoice aud={aud} canShare={canShare} rp={rp} />
  </>);
}

/** Nhãn vai của một bộ lọc dùng chung trên danh sách; không vai ⇒ không vẽ. */
function SharedRolesTag({ view, roles }: { view: SharedView; roles?: readonly RoleOption[] }): ReactElement | null {
  const { t } = useT();
  const line = sharedRolesLabel(view.roles, roles);
  return line ? <span className="bz-views-br bz-views-roles">{t('views.roles_tag', { roles: line })}</span> : null;
}

/**
 * Saved-filters menu: personal views stored under `viewsKey` via `core.me.meta` and shared tenant views from `core.views.shared.list`, with save and apply.
 * Roles offered when sharing come from `SharedRolesProvider`; without one there is no role choice (as before).
 * @bizcity-role UIX DAT
 */
export function SavedViews({ meta, call, viewsKey, search, onSearch }: { meta: ScreenMeta; call: Call; viewsKey: string; search: string; onSearch: (s: string) => void }): ReactElement | null {
  const { t } = useT();
  const rp = useRolePick();
  const [value, setValue] = useState<unknown>(undefined);
  const [state, setState] = useState<'loading' | 'ready' | 'off' | 'error'>('loading');
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // [2026-12-03 07:19 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 — phần "Dùng chung · đơn vị" (mockup bo-loc-dung-chung v1…v4, chủ duyệt 2026-12-03): đọc core.views.shared.list;
  //   app chưa gắn ⇒ không có phần này (như trước). Khung lưu có "Ai thấy" (Q-V-1), trùng tên ⇒ báo sẽ thay (Q-V-2), chi nhánh hiện để dùng nhưng khoá sửa (Q-V-3).
  const [shared, setShared] = useState<SharedViews>({ items: [], canWrite: false });
  const [sState, setSState] = useState<'loading' | 'ready' | 'off' | 'error'>('loading');
  const [sErr, setSErr] = useState<string | null>(null);
  const [sTick, setSTick] = useState(0);
  const [aud, setAud] = useState<ViewAudience>('me');
  const [delShared, setDelShared] = useState<SharedView | null>(null);
  useEffect(() => {
    let live = true;
    call('core.me.meta.list', { prefix: viewsKey }).then((r) => { if (live) { setValue(r?.values?.[viewsKey]); setState('ready'); } },
      (e) => { if (live) setState(e?.code === 'NOT_FOUND' && !e?.status ? 'off' : 'error'); });
    return () => { live = false; };
  }, [call, viewsKey]);
  useEffect(() => {
    let live = true;
    setSState((s) => (s === 'off' ? s : 'loading'));
    call('core.views.shared.list', { screen: meta.key }).then((r) => { if (live) { setShared(sharedViewsOfResult(r)); setSState('ready'); } },
      // [2026-12-03 08:17 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — câu lỗi phần dùng chung theo ngôn ngữ (t)
      (e) => { if (!live) return; if (sharedViewsOff(e)) setSState('off'); else { setSErr(sharedViewsError(e, 'đọc', t)); setSState('error'); } });
    return () => { live = false; };
  }, [call, meta.key, sTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = state !== 'off';
  const hasShared = sState !== 'off';
  if (!mine && !hasShared) return null;
  const views = savedViewsOf(value, meta.key);
  const cur = (mine ? currentView(views, search, meta) : undefined) ?? (hasShared ? currentView(shared.items, search, meta) : undefined);
  const curShared = cur && !views.includes(cur) ? cur : undefined;
  const canShare = sState === 'ready' && shared.canWrite;
  const canSave = (mine && state === 'ready') || canShare;
  const wantAud: ViewAudience = mine ? aud : 'tenant';
  const same = naming !== null && wantAud === 'tenant' ? sharedSameName(shared.items, naming) : undefined;
  const failed = (doing: 'lưu' | 'xoá') => (e: unknown) => { setBusy(false); setErr(sharedViewsError(e, doing, t)); };
  const save = (next: unknown, done: () => void) => {
    setBusy(true); setErr(null);
    call('core.me.meta.set', { key: viewsKey, value: next }).then(() => { setBusy(false); setValue(next); done(); },
      (e) => { setBusy(false); setErr(t('views.save_error', { message: e?.message ?? t('common.save_failed'), code: e?.code ?? 'INTERNAL_ERROR' })); });
  };
  const submit = () => {
    if (naming === null) return;
    if (wantAud === 'me') { const r = withView(value, meta.key, naming, normSearch(search, meta), t); if ('error' in r) { setErr(r.error); return; } save(r.value, () => { setNaming(null); setOpen(false); }); return; }
    const bad = viewNameError(naming, t); if (bad) { setErr(bad); return; }
    setBusy(true); setErr(null);
    call('core.views.shared.save', { screen: meta.key, name: naming.trim(), search: normSearch(search, meta), scope: 'tenant', ...rp.extra })
      .then(() => { setBusy(false); setNaming(null); setOpen(false); setSTick((t) => t + 1); }, failed('lưu'));
  };
  const removeShared = (v: SharedView) => {
    setBusy(true); setErr(null);
    call('core.views.shared.delete', { screen: meta.key, name: v.name, scope: 'tenant' })
      .then(() => { setBusy(false); setDelShared(null); setSTick((t) => t + 1); }, failed('xoá'));
  };
  const loading = (mine && state === 'loading') || (!mine && sState === 'loading');
  // [2026-12-03 08:17 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — chữ của menu ★ Bộ lọc (Của tôi · Dùng chung · đơn vị, hộp xoá, Ai thấy, cảnh báo, nút) qua khoá views.*;
  //   tên bộ lọc, mã chi nhánh, mã quyền và câu của máy chủ giữ nguyên
  const label = hasShared ? t('views.button_shared') : t('views.button');
  const apply = (s: string) => { setOpen(false); onSearch(s ? `?${s}` : ''); };
  return (
    <span className="bz-views">
      <button type="button" className="bz-views-btn" aria-haspopup="true" aria-expanded={open} disabled={loading} onClick={() => { setOpen(!open); setNaming(null); setErr(null); setDelShared(null); setAud('me'); rp.setPick([]); }}>
        {label}{loading ? ' …' : mine && state === 'error' && !hasShared ? t('views.read_failed_suffix') : cur ? `: ${cur.name}` : ''} ▾</button>
      {open && <div className="bz-views-pop" role="menu" aria-label={hasShared ? t('views.menu_label_shared') : t('views.menu_label')}>
        {mine && <div className="bz-views-sec" data-part="mine">
          {hasShared && <b>{t('views.mine')}</b>}
          {views.length === 0 && state === 'ready' && <p className="bz-hint">{t('views.none')}</p>}
          {state === 'error' && <p className="bz-field-error" role="alert">{t('views.read_failed')}</p>}
          <ul>{views.map((x) => (
            <li key={x.name} aria-current={(!curShared && cur?.name === x.name) || undefined}>
              <button type="button" role="menuitem" onClick={() => apply(x.search)}>{x.name}</button>
              <button type="button" className="bz-views-del" aria-label={t('views.delete', { name: x.name })} disabled={busy} onClick={() => save(withoutView(value, meta.key, x.name), () => {})}>✕</button>
            </li>))}</ul>
        </div>}
        {hasShared && <div className="bz-views-sec" data-part="shared" aria-busy={sState === 'loading' || undefined}>
          <b>{t('views.shared_title')}</b> <small className="bz-hint">{t('views.shared_hint')}</small>
          {sState === 'loading' && <p className="bz-hint">{t('views.shared_loading')}</p>}
          {sState === 'ready' && shared.items.length === 0 && <p className="bz-hint">{t('views.shared_none')}</p>}
          {sState === 'error' && <><p className="bz-field-error" role="alert">{sErr}</p><button type="button" className="bz-views-retry" onClick={() => setSTick((n) => n + 1)}>{t('common.retry')}</button></>}
          {sState === 'ready' && <ul>{shared.items.map((x) => {
            const del = sharedDeleteState(x, shared.canWrite, t);
            return (
              <li key={`${x.scope}:${x.branchId ?? ''}:${x.name}`} data-scope={x.scope} aria-current={curShared === x || undefined}>
                <button type="button" role="menuitem" onClick={() => apply(x.search)}>{x.name}<small>{x.scope === 'branch' && <span className="bz-views-br">{t('views.branch_tag', { code: x.branchCode ?? '' })}</span>}<SharedRolesTag view={x} roles={rp.roles} />{sharedViewLine(x, t)}</small></button>
                {del === 'del'
                  ? <button type="button" className="bz-views-del" aria-label={t('views.shared_delete', { name: x.name })} disabled={busy} onClick={() => { setDelShared(x); setNaming(null); setErr(null); }}>✕</button>
                  : del !== null && <button type="button" className="bz-views-del" aria-label={t('views.delete', { name: x.name })} disabled title={del}>✕</button>}
              </li>);
          })}</ul>}
        </div>}
        {delShared && <div className="bz-views-confirm" role="alertdialog" aria-label={t('views.shared_delete', { name: delShared.name })}>
          <b>{t('views.confirm_title', { name: delShared.name })}</b>
          <p>{t('views.confirm_body')}</p>
          <span><button type="button" onClick={() => setDelShared(null)}>{t('common.cancel')}</button><button type="button" className="bz-danger" disabled={busy} aria-busy={busy} onClick={() => removeShared(delShared)}>{t('views.confirm_delete')}</button></span>
        </div>}
        {!delShared && (naming === null
          ? canSave && <button type="button" className="bz-views-save" onClick={() => { setNaming(curShared ? '' : cur?.name ?? ''); setAud('me'); setErr(null); }}>{t('views.save_current')}</button>
          : <form className="bz-views-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
              <label htmlFor="bz-views-name">{t('views.name_label')}</label>
              <input id="bz-views-name" value={naming} maxLength={SAVED_VIEW_NAME_MAX} onChange={(e) => setNaming(e.target.value)} />
              {hasShared && <AudienceChoice mine={mine} aud={wantAud} setAud={setAud} canShare={canShare} ready={sState === 'ready'} rp={rp} />}
              {same && <p className="bz-views-warn" role="status">{sharedOverwriteWarning(same, t)}</p>}
              <span><button type="button" onClick={() => { setNaming(null); setErr(null); }}>{t('common.cancel')}</button><button type="submit" className="bz-primary" disabled={busy || (wantAud === 'tenant' && !canShare)} aria-busy={busy}>{wantAud === 'tenant' ? t('views.save_shared') : t('common.save')}</button></span>
            </form>)}
        {err && <p className="bz-field-error" role="alert">{err}</p>}
      </div>}
    </span>
  );
}

// [2026-12-02 07:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — mục "Thông tin thêm · <app>" trên chi tiết (mockup e2 / e3): giá trị + nhãn nguồn theo bậc (Q-E-2),
//   bốn trạng thái (đang tải · chưa nhập · lỗi có thử lại · không có quyền), sheet "Sửa thông tin thêm" có "Áp cho". Bậc tổ chức / chi nhánh: khoá kèm lý do
//   tới khi lõi có danh sách tổ chức / chi nhánh (hỏi lane T) — chỉ lưu bậc "Cả đơn vị".
/**
 * Detail section showing a record's extension fields with their source level, loading / empty / error / forbidden states and an edit sheet; renders nothing without an extension.
 * @bizcity-role UIX DAT
 */
export function ExtensionSection({ meta, call, id, initial }: { meta: ScreenMeta; call: Call; id: string; initial?: ExtValues | { error: Err } }): ReactElement | null {
  const { t } = useT();
  const ext = extInfo(meta);
  const [res, setRes] = useState<ExtValues | { error: Err } | undefined>(initial);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(false);
  const [vals, setVals] = useState<Record<string, unknown>>({});
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!ext || (initial && tick === 0)) return;
    let live = true; setRes(undefined);
    call(ext.get, { id }).then((r) => { if (live) setRes(r?.values ?? {}); }, (e) => { if (live) setRes({ error: e ?? { message: t('common.read_failed') } }); });
    return () => { live = false; };
  }, [id, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ext) return null;
  const head = (btn?: ReactElement) => <header><h3>{t('ext.title')} <span className="bz-ext-app">{ext.app}</span></h3>{btn}</header>;
  if (!res) return <section className="bz-ext-sec" data-state="loading" aria-label={t('ext.title')}>{head()}<div className="bz-state bz-loading" role="status">{t('ext.loading')}</div></section>;
  const er = 'error' in res && res.error && typeof res.error === 'object' && !('source' in res.error) ? (res.error as { code?: string; message?: string; requestId?: string }) : null;
  if (er) {
    const forbidden = er.code === 'FORBIDDEN';
    return <section className="bz-ext-sec" data-state={forbidden ? 'forbidden' : 'error'} aria-label={t('ext.title')}>{head(forbidden ? undefined : <button type="button" onClick={() => setTick((n) => n + 1)}>{t('common.retry')}</button>)}
      {forbidden ? <div className="bz-state bz-forbidden" role="alert">{t('ext.forbidden_app', { app: ext.app })}</div>
        : <div className="bz-state bz-error" role="alert"><b>{t('ext.read_failed_title')}</b>{t('ext.read_failed_remedy', { code: er.code ?? 'INTERNAL_ERROR', request: er.requestId ? ` · ${er.requestId}` : '' })}</div>}</section>;
  }
  const got = res as ExtValues; // đã loại nhánh lỗi ở trên
  const init = extInitial(got);
  const empty = extEmpty(got);
  const open = () => { setVals(init.values); setErrs({}); setEditing(true); };
  const save = () => {
    const local = validateForm(ext.fields.filter((f) => !init.masked.includes(f.name)), vals, t);
    setErrs(local); if (Object.keys(local).length) return;
    const diff = extChanged(init.values, vals, init.masked);
    if (!Object.keys(diff).length) { setEditing(false); return; }
    const norm = formInput(ext.fields.filter((f) => f.name in diff), diff);
    setBusy(true);
    call(ext.set, { id, values: Object.fromEntries(Object.keys(diff).map((k) => [k, diff[k] === null ? null : norm[k] ?? diff[k]])), scope: { type: 'tenant' } })
      .then(() => { setBusy(false); setEditing(false); setTick((n) => n + 1); }, (e) => { setBusy(false); const s = serverErrors(e ?? {}, t); setErrs({ ...s, _form: s._form ?? t('ext.save_error', { message: e?.message ?? t('common.save_failed') }) }); });
  };
  return (
    <section className="bz-ext-sec" data-state={empty ? 'empty' : 'ready'} aria-label={t('ext.title')}>
      {head(<button type="button" onClick={open}>{empty ? t('ext.enter') : t('ext.edit')}</button>)}
      {empty ? <p className="bz-hint">{t('ext.empty', { app: ext.app })}</p>
        : <dl className="bz-info">{ext.fields.map((f) => { const x = got[f.name]; const lab = sourceLabel(x?.source, isMasked(x?.value), t);
            return <div key={f.name}><dt>{f.label}</dt><dd>{x?.value == null || x.value === '' ? '—' : f.valueLabels ? labelOf(x.value, f.valueLabels) : show(x.value, f.kind, f.scale, t)}{lab ? <span className="bz-src" data-src={x?.source ?? ''}>{lab}</span> : null}</dd></div>; })}</dl>}
      {editing && <aside className="bz-sheet bz-ext-sheet" role="dialog" aria-label={t('ext.edit_title', { app: ext.app })} onKeyDown={(e) => { if (e.key === 'Escape') setEditing(false); }}>
        <header><h2>{t('ext.edit_title', { app: ext.app })}</h2><span className="bz-hint">{t('common.esc_hint')}</span></header>
        <div className="bz-fields">
          <div className="bz-field" role="radiogroup" aria-label={t('ext.apply_to')}><label>{t('ext.apply_to')}</label>
            <label className="bz-scope"><input type="radio" name="bz-scope" defaultChecked /> {t('ext.scope_tenant')}</label>
            <label className="bz-scope bz-locked"><input type="radio" name="bz-scope" disabled /> {t('ext.scope_org')} <small>{t('ext.scope_org_locked')}</small></label>
          </div>
          {ext.fields.map((f) => { const fm = { ...f, ...(init.masked.includes(f.name) ? { masked: true } : {}) } as FieldMeta;
            return <div key={f.name} className={`bz-field${errs[f.name] ? ' bz-invalid' : ''}`}>
              <label htmlFor={`bz-f-${f.name}`}>{f.label}{fm.masked ? <span className="bz-hint">{t('field.masked')}</span> : null}</label>
              <Input f={fm} value={vals[f.name]} call={call} onChange={(v) => setVals({ ...vals, [f.name]: v })} />
              {errs[f.name] && <p className="bz-field-error" role="alert">{errs[f.name]}</p>}
            </div>; })}
          {errs._form && <div className="bz-state bz-error" role="alert">{errs._form}</div>}
        </div>
        {/* [2026-12-09 09:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2b — nút chân sheet "Thông tin thêm" là ui-kit Btn */}
        <footer><Btn disabled={busy} onClick={() => setEditing(false)}>{t('common.cancel')}</Btn><Btn tone="primary" className="bz-primary" busy={busy} onClick={save}>{t('ext.save_tenant')}</Btn></footer>
      </aside>}
    </section>
  );
}
