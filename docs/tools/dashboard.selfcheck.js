// [2026-12-02 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-③ — self-check trình duyệt màn Tổng quan + chân trang Open Silk (CHỈ ĐỌC). R-UX-13 / R-UX-14.
//
// Dùng ở đâu: màn Tổng quan của một app Open Silk (app mẫu: VI_DU_DEV=1 node examples/server.mjs ⇒ http://127.0.0.1:8130/#/tong-quan).
//   Mở màn, đợi thẻ tải xong, dán toàn bộ tệp vào Console. Không ghi, không lưu gì; chạy lại bao nhiêu lần cũng được.
// Kiểm gì: GET /api/v1/meta/about (công khai) · khối .bz-dashboard · từng thẻ [data-card] (trạng thái, thẻ lỗi có câu "Cách sửa") · chân trang .bz-footer
//   ("Open Silk phiên bản x" khớp số máy chủ trả) · thẻ số xếp trước thẻ còn lại. Không in dữ liệu nghiệp vụ, chỉ trạng thái và số đếm.
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

  let about = null;
  try { const r = await fetch('/api/v1/meta/about', { credentials: 'same-origin' }); const b = await r.json().catch(() => null); about = r.ok ? (b && 'data' in b ? b.data : b) : null;
    add('1. core.meta.about trả phiên bản', about && about.openSilk ? 'PASS' : r.status === 404 ? 'SKIP' : 'FAIL', '/api/v1/meta/about', about ? `Open Silk ${about.openSilk?.version ?? about.openSilk}` : `HTTP ${r.status}`); }
  catch (e) { add('1. core.meta.about trả phiên bản', 'FAIL', '/api/v1/meta/about', e && e.name); }

  const dash = document.querySelector('.bz-dashboard');
  if (!dash) add('2. Có màn Tổng quan', 'SKIP', '.bz-dashboard', 'trang này không phải màn Tổng quan — mở #/tong-quan rồi chạy lại');
  else {
    add('2. Có màn Tổng quan', 'PASS', '.bz-dashboard', dash.querySelector('h1')?.textContent ?? '');
    for (let i = 0; i < 20 && dash.querySelector('[data-card][data-state="loading"]'); i++) await sleep(250);
    const cards = [...dash.querySelectorAll('[data-card]')];
    const by = (s) => cards.filter((c) => c.dataset.state === s).length;
    add('3. Mọi thẻ tải xong', by('loading') === 0 ? 'PASS' : 'FAIL', '[data-card]', `${cards.length} thẻ · sẵn sàng ${by('ready')} · rỗng ${by('empty')} · lỗi ${by('error')} · không quyền ${by('forbidden')} · đang tải ${by('loading')}`);
    const loi = cards.filter((c) => c.dataset.state === 'error');
    add('4. Thẻ lỗi có câu + Cách sửa', loi.length === 0 ? 'SKIP' : loi.every((c) => /Cách sửa/.test(c.textContent)) ? 'PASS' : 'FAIL', '[data-state=error]', loi.length ? loi.map((c) => c.dataset.card).join(', ') : 'không có thẻ lỗi');
    const kpiFirst = !!dash.querySelector('.bz-kpis') && (!dash.querySelector('.bz-dash-grid') || dash.querySelector('.bz-kpis').compareDocumentPosition(dash.querySelector('.bz-dash-grid')) & Node.DOCUMENT_POSITION_FOLLOWING);
    add('5. Thẻ số xếp đầu', dash.querySelector('.bz-kpis') ? (kpiFirst ? 'PASS' : 'FAIL') : 'SKIP', '.bz-kpis', dash.querySelector('.bz-kpis') ? '' : 'màn không có thẻ số');
  }

  const foot = document.querySelector('.bz-footer .bz-version');
  const want = about && about.openSilk ? String(about.openSilk.version ?? about.openSilk) : null;
  if (!foot) add('6. Chân trang Open Silk', 'FAIL', '.bz-footer', 'không thấy chân trang — app chưa đặt <OpenSilkFooter call={call} /> (R-UX-13)');
  else if (!want) add('6. Chân trang Open Silk', 'SKIP', '.bz-footer', 'không đọc được phiên bản máy chủ để so');
  else add('6. Chân trang Open Silk', foot.textContent.includes(want) ? 'PASS' : 'FAIL', '.bz-footer', `"${foot.textContent.trim()}" · máy chủ ${want}`);

  console.log(`[dashboard.selfcheck] ${location.origin + location.pathname}${location.hash} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((r) => r.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-006 task=S007-③-dashboard surface=${location.hash || location.pathname} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
