// [2026-12-03 07:23 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 — self-check trình duyệt "Bộ lọc dùng chung" trong menu ★ Bộ lọc (mockup bo-loc-dung-chung v1…v4) — CHỈ ĐỌC.
//
// Dùng ở đâu: màn danh sách có menu ★ Bộ lọc và app gắn core.views.shared.* (app mẫu: VI_DU_DEV=1 node examples/server.mjs ⇒ http://127.0.0.1:8130/#/vidu.tai-san/list).
//   Mở màn danh sách, đợi tải xong, dán cả tệp vào Console. Tệp tự MỞ menu để đọc rồi đóng lại; không lưu, không xoá gì; chạy lại bao nhiêu lần cũng được.
//   Không in chuỗi lọc — chỉ tên bộ lọc (tối đa 3), số đếm, quyền.
// Kiểm gì: GET /api/v1/views/shared/<màn> · menu có phần "Dùng chung · đơn vị" · mỗi bộ lọc máy chủ trả có một dòng (đúng bậc data-scope) ·
//   ✕ dùng chung chỉ hiện khi canWrite (bộ lọc chi nhánh: ✕ khoá kèm lý do) · không tràn ngang ở bề rộng hiện tại.
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const key = document.querySelector('meta[name="vi-du-key"]')?.content; // chỉ app mẫu; app thật dùng phiên (cookie)
  const headers = key && !key.startsWith('__') ? { 'x-api-key': key } : {};
  const tier = innerWidth < 640 ? 'điện thoại' : innerWidth < 1024 ? 'máy tính bảng' : 'máy tính';
  const screen = decodeURIComponent(location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] ?? '');
  const ep = `/api/v1/views/shared/${encodeURIComponent(screen)}`;

  let d = null;
  if (!screen) add('1. Đọc bộ lọc dùng chung', 'SKIP', '/api/v1/views/shared/:screen', 'URL không có màn — mở #/<màn>/list');
  else {
    const r = await fetch(ep, { credentials: 'same-origin', headers });
    const b = await r.json().catch(() => null); d = r.ok && b && 'data' in b ? b.data : null;
    add('1. Đọc bộ lọc dùng chung', r.ok ? 'PASS' : r.status === 404 ? 'SKIP' : 'FAIL', ep,
      r.ok ? `${d.items.length} bộ lọc · canWrite=${d.canWrite}` : r.status === 404 ? 'app chưa gắn core.views.shared.*' : `HTTP ${r.status} · ${b?.error?.code ?? ''}`);
  }

  let btn = null; for (let i = 0; i < 24 && !(btn = document.querySelector('.bz-views-btn:not([disabled])')); i++) await sleep(250);
  if (!btn) add('2. Menu ★ Bộ lọc', 'SKIP', '.bz-views-btn', 'không thấy nút (màn không truyền viewsKey) hoặc còn đang tải');
  else {
    const wasOpen = btn.getAttribute('aria-expanded') === 'true';
    if (!wasOpen) btn.click();
    let sec = null; for (let i = 0; i < 24 && (!(sec = document.querySelector('.bz-views-sec[data-part="shared"]')) || sec.getAttribute('aria-busy')); i++) await sleep(250);
    add('2. Menu có phần "Dùng chung · đơn vị"', sec ? 'PASS' : d ? 'FAIL' : 'SKIP', '.bz-views-sec[data-part=shared]', sec ? `nút "${btn.textContent.trim().slice(0, 40)}"` : d ? 'máy chủ có mà menu không vẽ' : 'app chưa gắn — đúng là không có phần này');
    if (sec && d) {
      const li = [...sec.querySelectorAll('li')];
      const thieu = d.items.filter((x) => !li.some((l) => l.dataset.scope === x.scope && l.querySelector('button')?.firstChild?.textContent === x.name)).map((x) => x.name);
      add('3. Mỗi bộ lọc máy chủ trả có một dòng', thieu.length || li.length !== d.items.length ? 'FAIL' : 'PASS', ep,
        `máy chủ ${d.items.length} · menu ${li.length}${thieu.length ? ` · thiếu ${thieu.slice(0, 3).join(', ')}` : ''}`);
      const del = li.filter((l) => l.dataset.scope === 'tenant' && l.querySelector('.bz-views-del:not([disabled])'));
      const brLock = li.filter((l) => l.dataset.scope === 'branch').every((l) => { const x = l.querySelector('.bz-views-del'); return !x || (x.disabled && x.title); });
      const tenantN = li.filter((l) => l.dataset.scope === 'tenant').length;
      add('4. ✕ dùng chung theo quyền', (d.canWrite ? del.length === tenantN : del.length === 0) && brLock ? 'PASS' : 'FAIL', '.bz-views-del',
        `canWrite=${d.canWrite} · ✕ mở ${del.length}/${tenantN}${brLock ? '' : ' · ✕ chi nhánh không khoá kèm lý do'}`);
      const pop = document.querySelector('.bz-views-pop');
      add('5. Không tràn ngang', pop && pop.scrollWidth <= pop.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1 ? 'PASS' : 'FAIL', '.bz-views-pop', `${tier} · ${innerWidth}px`);
    }
    if (!wasOpen && btn.getAttribute('aria-expanded') === 'true') btn.click(); // trả menu về như trước
  }

  console.log(`[bo-loc-dung-chung.selfcheck] ${location.origin + location.pathname}${location.hash} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((x) => x.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-007 task=S007-V-3-G4 surface=${location.hash || '/'} tier=${tier} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
