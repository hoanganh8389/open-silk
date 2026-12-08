// [2026-12-08 06:57 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a — self-check trình duyệt màn "Vai & quyền" (mockup u5) — CHỈ ĐỌC.
//
// Dùng ở đâu: app có gắn ROLE_ACTIONS của lõi và vẽ <RolesScreen>. Đăng nhập bằng người có users:write, mở màn Vai & quyền (có thể kèm ?role=… / view=… / q=…),
//   đợi tải xong, dán cả tệp vào Console. Không ghi gì, không bấm nút; chạy lại bao nhiêu lần cũng được. Chỉ in số đếm và khoá vai / quyền (không có dữ liệu người).
// Kiểm gì: GET /api/v1/roles · GET /api/v1/roles/:key (vai đang xem) · màn đã dựng (.bz-roles) · vai trong danh sách là liên kết thật (<a href>) và vai đang xem
//   khớp URL · số dòng ma trận = số quyền máy chủ sau lọc của URL · ô Cấm thì quyền không được tính là có · không tràn ngang.
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const key = document.querySelector('meta[name="vi-du-key"]')?.content;
  const token = sessionStorage.getItem('bizcity.accessToken');
  const headers = token ? { authorization: `Bearer ${token}` } : key && !key.startsWith('__') ? { 'x-api-key': key } : {};
  const tier = innerWidth < 640 ? 'điện thoại' : innerWidth < 1024 ? 'máy tính bảng' : 'máy tính';
  const qs = new URLSearchParams((location.hash.split('?')[1] ?? location.search.slice(1)));
  const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const unwrap = (b) => b?.data ?? b;

  const r = await fetch('/api/v1/roles', { credentials: 'same-origin', headers });
  const list = unwrap(await r.json().catch(() => null))?.roles;
  add('1. Đọc danh sách vai', r.ok && Array.isArray(list) ? 'PASS' : r.status === 401 || r.status === 403 ? 'SKIP' : 'FAIL', '/api/v1/roles',
    r.ok ? `${list?.length ?? '?'} vai` : r.status === 403 ? 'thiếu users:write' : r.status === 404 ? 'app chưa gắn ROLE_ACTIONS' : `HTTP ${r.status}`);

  let root = null; for (let i = 0; i < 24 && !(root = document.querySelector('.bz-roles')); i++) await sleep(250);
  if (!root) { add('2. Màn Vai & quyền', 'SKIP', '.bz-roles', 'không phải màn Vai & quyền — mở màn rồi chạy lại'); }
  else {
    for (let i = 0; i < 24 && document.querySelector('.bz-roles .bz-state[aria-busy="true"]'); i++) await sleep(250);
    const links = [...root.querySelectorAll('.bz-roles-list li')];
    const noHref = links.filter((li) => !li.querySelector('a[href]'));
    add('2. Vai là liên kết thật', !links.length ? 'SKIP' : noHref.length ? 'FAIL' : 'PASS', '.bz-roles-list a[href]', `${links.length} vai · ${noHref.length} không có href`);
    add('3. Số vai trên màn = máy chủ', !Array.isArray(list) ? 'SKIP' : links.length === list.length ? 'PASS' : 'FAIL', '.bz-roles-list li', `màn ${links.length} · máy chủ ${list?.length ?? '—'}`);
    const det = root.querySelector('.bz-roles-detail');
    const cur = det?.dataset.role;
    const want = qs.get('role');
    add('4. Vai đang xem khớp URL', !det ? 'SKIP' : !want || want === cur ? 'PASS' : 'FAIL', '?role · [data-role]', `URL ${want ?? '(trống ⇒ vai đầu)'} · màn ${cur ?? '—'}`);
    if (cur) {
      const g = await fetch(`/api/v1/roles/${encodeURIComponent(cur)}`, { credentials: 'same-origin', headers });
      const d = unwrap(await g.json().catch(() => null));
      add('5. Đọc ma trận của vai', g.ok && Array.isArray(d?.permissions) ? 'PASS' : g.status === 401 || g.status === 403 ? 'SKIP' : 'FAIL', '/api/v1/roles/:key', g.ok ? `${d?.permissions?.length ?? '?'} quyền` : `HTTP ${g.status}`);
      if (Array.isArray(d?.permissions)) {
        const view = ['diff', 'high'].includes(qs.get('view')) ? qs.get('view') : 'all';
        const q = fold((qs.get('q') ?? '').trim());
        const expect = d.permissions.filter((p) => (view === 'all' || (view === 'diff' ? p.from === 'allow' || !!p.deniedBy : p.risk === 'high')) && (!q || fold(`${p.key} ${p.label}`).includes(q))).length;
        const shown = det.querySelectorAll('tr[data-perm]').length;
        add('6. Số dòng ma trận = máy chủ sau lọc', shown === expect ? 'PASS' : 'FAIL', 'tr[data-perm]', `${view}${q ? ' + tìm' : ''}: màn ${shown} · máy chủ ${expect}`);
        const wrong = [...det.querySelectorAll('tr[data-perm]')].filter((tr) => tr.querySelector('.bz-roles-deny') && tr.dataset.granted);
        add('7. Cấm luôn thắng', wrong.length ? 'FAIL' : 'PASS', '[data-cell="deny"]', wrong.length ? `${wrong.length} quyền bị Cấm mà vẫn tính là có` : 'không quyền nào vừa Cấm vừa có');
        // [2026-12-08 07:10 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5b — phần sửa (vẫn chỉ đọc): ô là nút đúng khi vai riêng còn dùng; ô khoá có lý do; số đánh dấu = thanh.
        const btns = [...det.querySelectorAll('td[data-cell] button.bz-roles-tg')];
        const editable = d.type === 'tenant' && d.isActive !== false;
        add('9. Ô sửa được khớp loại vai', !btns.length && editable ? 'SKIP' : editable === btns.length > 0 ? 'PASS' : 'FAIL', 'button.bz-roles-tg',
          !btns.length && editable ? 'vai riêng nhưng không có nút — có thể thiếu quyền ghi (canWrite)' : `${d.type}${d.isActive === false ? ' · ngừng dùng' : ''} · ${btns.length} nút`);
        const noWhy = btns.filter((b) => b.disabled && !b.title);
        add('10. Ô khoá có lý do', !btns.length ? 'SKIP' : noWhy.length ? 'FAIL' : 'PASS', 'button[disabled][title]', `${btns.filter((b) => b.disabled).length} ô khoá · ${noWhy.length} thiếu lý do`);
        const marked = det.querySelectorAll('td[data-pending]').length;
        const bar = root.querySelector('.bz-roles-bar');
        add('11. Thanh thay đổi khớp ô đánh dấu', !btns.length ? 'SKIP' : (marked > 0) === !!bar ? 'PASS' : 'FAIL', '.bz-roles-bar · td[data-pending]', `${marked} ô đánh dấu · thanh ${bar ? 'có' : 'không'}`);
        // [2026-12-08 07:27 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5c — nút "Ngừng dùng…" chỉ ở vai riêng còn dùng; khoá thì có lý do. Không bấm.
        const arc = det.querySelector('[data-act="archive"]');
        add('12. "Ngừng dùng…" đúng vai', !btns.length && !arc ? 'SKIP' : !!arc === editable && (!arc?.disabled || !!arc.title) ? 'PASS' : 'FAIL', '[data-act="archive"]',
          `${d.type}${d.isActive === false ? ' · ngừng dùng' : ''} · nút ${arc ? (arc.disabled ? 'khoá' : 'mở') : 'không'}`);
      }
    }
    add('8. Không tràn ngang', root.scrollWidth <= root.clientWidth + 1 ? 'PASS' : 'FAIL', '.bz-roles', `${tier} · ${innerWidth}px`);
  }

  console.log(`[vai-quyen.selfcheck] ${location.origin + location.pathname} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((x) => x.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-003 task=S003-21-u5 surface=${location.pathname} tier=${tier} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
