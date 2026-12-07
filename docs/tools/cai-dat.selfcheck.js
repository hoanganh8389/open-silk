// [2026-12-03 12:00 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G5 — self-check trình duyệt màn "Cài đặt chung" (mockup f9) — CHỈ ĐỌC.
//
// Dùng ở đâu: app có gắn SETTINGS_ACTIONS của lõi (app mẫu: VI_DU_DEV=1 node examples/server.mjs ⇒ http://127.0.0.1:8130/#/cai-dat, hoặc #/cai-dat?bac=user).
//   Mở màn, đợi tải xong, dán cả tệp vào Console. Không ghi gì; chạy lại bao nhiêu lần cũng được. Không in giá trị cài đặt — chỉ khoá, nguồn, số đếm.
// Kiểm gì: GET /api/v1/settings/values · mỗi khoá một dòng [data-key] · nguồn trên trang (data-src) khớp nguồn máy chủ ở bậc đơn vị · bậc trên URL (?bac=) = tab đang chọn ·
//   bậc Chi nhánh khoá KÈM lý do · không có khoá kiểu bí mật · không tràn ngang.
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const key = document.querySelector('meta[name="vi-du-key"]')?.content;
  const headers = key && !key.startsWith('__') ? { 'x-api-key': key } : {};
  const tier = innerWidth < 640 ? 'điện thoại' : innerWidth < 1024 ? 'máy tính bảng' : 'máy tính';

  const r = await fetch('/api/v1/settings/values', { credentials: 'same-origin', headers });
  const b = await r.json().catch(() => null); const d = b && 'data' in b ? b.data : b;
  add('1. Đọc sổ cài đặt', r.ok ? 'PASS' : r.status === 403 ? 'SKIP' : 'FAIL', '/api/v1/settings/values', r.ok ? `${d.items.length} khoá` : r.status === 404 ? 'app chưa gắn SETTINGS_ACTIONS' : `HTTP ${r.status}`);
  if (r.ok) add('2. Không có khoá kiểu bí mật', d.items.some((i) => /(^|\.)(secret|password|token|apikey|api_key|connections)(\.|$)/i.test(i.key)) ? 'FAIL' : 'PASS', '/api/v1/settings/values', 'khoá bí mật không đi đường chung');

  let root = null; for (let i = 0; i < 24 && !(root = document.querySelector('.bz-set')); i++) await sleep(250);
  if (!root) add('3. Màn Cài đặt', 'SKIP', '.bz-set', 'không phải màn Cài đặt — mở #/cai-dat rồi chạy lại');
  else {
    for (let i = 0; i < 24 && root.querySelector('.bz-state[aria-busy]'); i++) await sleep(250);
    const view = root.dataset.view ?? null;
    const urlBac = new URLSearchParams(location.hash.split('?')[1] ?? '').get('bac') ?? 'tenant';
    const tab = root.querySelector('[role="tab"][aria-selected="true"]')?.textContent.trim();
    add('3. Bậc trên URL = tab đang chọn', view === urlBac ? 'PASS' : 'FAIL', '?bac= · [role=tab]', `URL ${urlBac} · màn ${view ?? '—'} · tab "${tab ?? '—'}"`);
    const nhanh = [...root.querySelectorAll('[role="tab"]')].find((x) => x.textContent.trim() === 'Chi nhánh');
    add('4. Bậc Chi nhánh khoá kèm lý do', !nhanh ? 'SKIP' : nhanh.disabled && nhanh.title ? 'PASS' : nhanh.disabled ? 'FAIL' : 'SKIP', '[role=tab]', nhanh ? (nhanh.disabled ? (nhanh.title || 'khoá mà không có lý do') : 'đã mở (có nguồn chi nhánh)') : 'không có tab');
    if (r.ok) {
      const dom = [...root.querySelectorAll('[data-key]')];
      const thieu = d.items.filter((i) => !dom.some((x) => x.dataset.key === i.key)).map((i) => i.key);
      add('5. Mỗi khoá một dòng', thieu.length ? 'FAIL' : 'PASS', '[data-key]', `máy chủ ${d.items.length} · trang ${dom.length}${thieu.length ? ` · thiếu ${thieu.slice(0, 3).join(', ')}` : ''}`);
      if (view === 'tenant') {
        const lech = d.items.filter((i) => { const el = root.querySelector(`[data-key="${CSS.escape(i.key)}"] [data-src]`); const want = typeof i.source === 'string' ? i.source : i.source.scope; return el && el.dataset.src !== want; });
        add('6. Nguồn giá trị khớp máy chủ (bậc đơn vị)', lech.length ? 'FAIL' : 'PASS', '[data-src]', lech.length ? `lệch: ${lech.map((i) => i.key).slice(0, 3).join(', ')}` : d.items.map((i) => typeof i.source === 'string' ? i.source : i.source.scope).join(' · '));
      } else add('6. Nguồn giá trị khớp máy chủ (bậc đơn vị)', 'SKIP', '[data-src]', 'đang xem bậc cá nhân — mở #/cai-dat để so bậc đơn vị');
    }
    // [2026-12-03 12:25 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — nút "Sửa…" mở đúng theo canWrite của máy chủ (thiếu quyền ⇒ khoá kèm quyền cần); có "Lịch sử"
    if (r.ok) {
      const sai = d.items.filter((i) => { const b = [...(root.querySelector(`[data-key="${CSS.escape(i.key)}"]`)?.querySelectorAll('button') ?? [])].find((x) => x.textContent.trim() === 'Sửa…');
        return !b || (i.canWrite ? b.disabled : !(b.disabled && b.title)); });
      const lichSu = d.items.filter((i) => [...(root.querySelector(`[data-key="${CSS.escape(i.key)}"]`)?.querySelectorAll('button') ?? [])].some((x) => x.textContent.trim() === 'Lịch sử')).length;
      add('7. "Sửa…" theo quyền ghi + có "Lịch sử"', sai.length || lichSu !== d.items.length ? 'FAIL' : 'PASS', 'button Sửa… / Lịch sử', sai.length ? `lệch quyền: ${sai.map((i) => i.key).slice(0, 3).join(', ')}` : `${d.items.filter((i) => i.canWrite).length} / ${d.items.length} khoá ghi được · ${lichSu} nút lịch sử`);
    }
    add('9. Không tràn ngang', root.scrollWidth <= root.clientWidth + 1 ? 'PASS' : 'FAIL', '.bz-set', `${tier} · ${innerWidth}px`);
  }

  console.log(`[cai-dat.selfcheck] ${location.origin + location.pathname}${location.hash} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((x) => x.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-007 task=S007-V-3-G5 surface=${location.hash || '/'} tier=${tier} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
