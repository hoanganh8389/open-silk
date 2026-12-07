// [2026-12-04 10:30 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 — self-check trình duyệt màn "Nhập từ tệp" (mockup n1…n7) — CHỈ ĐỌC.
//
// Dùng ở đâu: màn danh sách có nhập (app mẫu: VI_DU_DEV=1 node examples/server.mjs ⇒ http://127.0.0.1:8130/#/vidu.tai-san/list).
//   Đợi danh sách tải xong, dán cả tệp vào Console. Muốn kiểm cả sheet: bấm "Nhập…" trước rồi chạy lại.
//   Không ghi, không gửi tệp, không chạy thử; chạy lại bao nhiêu lần cũng được. Không in nội dung tệp mẫu — chỉ tên, cỡ, hai byte đầu.
// Kiểm gì: GET /api/v1/meta/screens (meta.import theo quyền) · GET <path>/import-template (base64 ⇒ xlsx) · GET /api/v1/imports (việc nền của tôi) ·
//   nút "Nhập…" có đúng khi meta.import có · sheet (nếu đang mở): thanh đúng bốn bước, bước sau khoá, ô chọn tệp nhận .xlsx/.csv · không tràn ngang.
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const key = document.querySelector('meta[name="vi-du-key"]')?.content; // chỉ app mẫu; app thật dùng phiên (cookie)
  const headers = key && !key.startsWith('__') ? { 'x-api-key': key } : {};
  const get = async (url) => { const r = await fetch(url, { credentials: 'same-origin', headers }); const b = await r.json().catch(() => null); return { status: r.status, ok: r.ok, data: b && 'data' in b ? b.data : b }; };
  const raw = location.hash.replace(/^#\/?/, ''); const at = raw.indexOf('?');
  const [screen = '', view = 'list'] = (at < 0 ? raw : raw.slice(0, at)).split('/').map(decodeURIComponent);
  const tier = innerWidth < 640 ? 'điện thoại' : innerWidth < 1024 ? 'máy tính bảng' : 'máy tính';

  let imp = null; let entity = null;
  if (!screen) add('1. Màn có nhập', 'SKIP', '/api/v1/meta/screens', 'URL không có màn — mở #/<màn>/list');
  else {
    const r = await get(`/api/v1/meta/screens?key=${encodeURIComponent(screen)}`);
    const m = r.ok ? (r.data?.screens ?? [])[0] : null; imp = m?.import ?? null; entity = m?.entity ?? null;
    add('1. Màn có nhập (meta.import theo quyền)', !r.ok ? 'FAIL' : imp ? 'PASS' : 'SKIP', `/api/v1/meta/screens?key=${screen}`,
      !r.ok ? `HTTP ${r.status}` : imp ? `${imp.id} · quyền ${imp.permission}` : 'màn không khai import hoặc người này thiếu quyền ghi');
  }

  const routes = await get('/vi-du/tuyen').then((r) => (r.ok ? r.data : null), () => null); // app mẫu công bố bảng tuyến; app thật: SKIP
  const tplId = imp ? imp.id.replace(/\.import$/, '.import-template') : null;
  const tplPath = tplId && routes?.[tplId]?.path;
  if (!imp) add('2. Tệp mẫu (.xlsx, base64)', 'SKIP', '<path>/import-template', 'không có nhập');
  else if (!tplPath) add('2. Tệp mẫu (.xlsx, base64)', 'SKIP', `${tplId}`, 'không đọc được bảng tuyến của app (chỉ app mẫu công bố /vi-du/tuyen)');
  else {
    const r = await get(tplPath);
    let ok = false; let det = `HTTP ${r.status}`;
    if (r.ok && r.data?.encoding === 'base64') { const b = atob(r.data.content.slice(0, 8)); ok = b.charCodeAt(0) === 0x50 && b.charCodeAt(1) === 0x4b; det = `${r.data.filename} · ${r.data.columns?.length ?? 0} cột · zip=${ok}`; }
    add('2. Tệp mẫu (.xlsx, base64)', ok ? 'PASS' : 'FAIL', tplPath, det);
  }

  const jobs = await get('/api/v1/imports' + (entity ? `?entity=${encodeURIComponent(entity)}` : ''));
  add('3. Việc nhập nền của tôi', jobs.ok ? 'PASS' : jobs.status === 404 ? 'SKIP' : 'FAIL', '/api/v1/imports', jobs.ok ? `${(jobs.data?.items ?? []).length} việc · trạng thái: ${[...new Set((jobs.data?.items ?? []).map((j) => j.status))].join(', ') || '—'}` : jobs.status === 404 ? 'app chưa gắn IMPORT_ACTIONS' : `HTTP ${jobs.status}`);

  // [2026-12-04 07:22 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 đợt 2 — chuông: số chưa đọc trên nút khớp máy chủ; mục /imports/<id> phải là việc của tôi
  const bell = await get('/api/v1/notifications');
  const bellBtn = document.querySelector('.bz-bell .bz-bell-btn');
  if (bell.status === 404) add('3b. Chuông thông báo', 'SKIP', '/api/v1/notifications', 'app chưa gắn core.notify.*');
  else if (!bell.ok) add('3b. Chuông thông báo', 'FAIL', '/api/v1/notifications', `HTTP ${bell.status}`);
  else {
    const shown = Number(bellBtn?.querySelector('.bz-bell-n')?.textContent?.replace('+', '') || 0);
    const want = Math.min(bell.data?.unread ?? 0, 99);
    add('3b. Chuông thông báo', !bellBtn ? 'FAIL' : shown === want ? 'PASS' : 'FAIL', '/api/v1/notifications', bellBtn ? `máy chủ ${bell.data?.unread ?? 0} chưa đọc · nút hiện ${shown} (đọc lại mỗi 60 giây — lệch ngay sau khi có việc mới thì chạy lại)` : 'không thấy nút 🔔 trên thanh trên');
    const ids = (bell.data?.items ?? []).map((i) => /^\/imports\/(\d+)$/.exec(i.link ?? '')?.[1]).filter(Boolean);
    const mine = new Set((jobs.data?.items ?? []).map((j) => String(j.id)));
    add('3c. Mục chuông /imports/<id> là việc của tôi', !ids.length ? 'SKIP' : !jobs.ok ? 'SKIP' : ids.every((x) => mine.has(x)) ? 'PASS' : 'FAIL', '/api/v1/notifications ⇄ /api/v1/imports',
      ids.length ? `${ids.length} mục chuông nhập · ${ids.filter((x) => mine.has(x)).length} khớp việc của tôi (việc quá 7 ngày đã dọn ⇒ không khớp)` : 'chưa có thông báo nhập nền');
  }

  const btn = document.querySelector('.bz-list .bz-import');
  if (view !== 'list') add('4. Nút "Nhập…" trên danh sách', 'SKIP', '.bz-import', 'mở màn danh sách');
  else add('4. Nút "Nhập…" trên danh sách', !!btn === !!imp ? 'PASS' : 'FAIL', '.bz-import', `meta.import ${imp ? 'có' : 'không'} · nút ${btn ? 'có' : 'không'}`);

  const sheet = document.querySelector('.bz-imp');
  if (!sheet) add('5. Sheet nhập', 'SKIP', '.bz-imp', 'bấm "Nhập…" rồi chạy lại để kiểm sheet');
  else {
    const steps = [...sheet.querySelectorAll('.bz-imp-steps li')];
    const cur = steps.findIndex((li) => li.getAttribute('aria-current') === 'step') + 1;
    const lockedAfter = steps.slice(cur).every((li) => li.getAttribute('aria-disabled') === 'true');
    add('5. Thanh bốn bước, bước sau khoá', steps.length === 4 && cur >= 1 && lockedAfter ? 'PASS' : 'FAIL', '.bz-imp-steps', `${steps.length} bước · đang ở ${cur} · bước sau khoá: ${lockedAfter}`);
    const input = sheet.querySelector('input[type=file]');
    add('6. Ô chọn tệp nhận .xlsx/.csv', !input ? (cur === 1 ? 'FAIL' : 'SKIP') : input.accept === '.xlsx,.csv' ? 'PASS' : 'FAIL', 'input[type=file]', input ? input.accept : `đang ở bước ${cur}`);
    const err = sheet.querySelector('[role=alert][data-kind]');
    add('7. Lỗi trong sheet có cách sửa + mã', !err ? 'SKIP' : /Cách sửa/.test(err.textContent) && err.querySelector('.bz-code') ? 'PASS' : 'FAIL', '[role=alert][data-kind]', err ? `loại ${err.dataset.kind}` : 'không có lỗi đang hiện');
    add('8. Không tràn ngang', sheet.scrollWidth <= sheet.clientWidth + 1 ? 'PASS' : 'FAIL', '.bz-imp', `${tier} · ${innerWidth}px`);
  }

  console.log(`[nhap-tu-tep.selfcheck] ${location.origin + location.pathname}#/${screen}/${view} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((r) => r.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-005 task=S005-F8-3 surface=#/${screen}/${view} tier=${tier} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
