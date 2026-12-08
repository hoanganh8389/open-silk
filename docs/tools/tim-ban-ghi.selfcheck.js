// [2026-12-08 10:20 PM Johnny Chu - Chu Hoàng Anh] S003-20a — self-check trình duyệt ô tìm Ctrl K "màn + bản ghi" (MenuSearch có `records`) — CHỈ ĐỌC.
//
// Dùng ở đâu: trang app có khung AppFrame + ô tìm đầu trang (MenuSearch được gắn `records`), đã đăng nhập người có quyền đọc (documents:read).
//   Có thể đặt `?q=<chữ tìm>` trên địa chỉ trang trước khi dán (mặc định "an" — chữ phổ biến trong tên tiếng Việt). Dán cả tệp vào Console.
//   Không bấm, không ghi gì. Có MỘT lời gọi đọc tới GET /api/v1/search (cùng gốc, credentials: same-origin) — chỉ đọc; không in dòng dữ liệu, chỉ in số đếm / tên nguồn / có đường hay không.
//   Phần ô tìm trên trang: gõ chữ vào ô (ngoài script), chờ thả danh sách hiện, rồi dán lại để kiểm phần hiện.
// Kiểm gì: ô tìm có và chữ gợi ý nói "bản ghi" · Ctrl K đưa con trỏ vào ô · lõi trả nhóm theo nguồn (401 ⇒ SKIP phiên, 403 ⇒ SKIP quyền) ·
//   nếu danh sách thả đang mở: nút chọn được đều có tiêu đề, dòng không đường hiện mờ (không role=option), số mục chọn = số nút.
(async () => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const q = new URLSearchParams(location.search).get('q') || 'an';
  const box = document.querySelector('.bz-msearch input[name="bz-menu-search"]');
  if (!box) add('1. Ô tìm đầu trang', 'SKIP', '.bz-msearch input', 'không thấy ô tìm (trang chưa dùng AppFrame / MenuSearch)');
  else {
    const ph = box.getAttribute('placeholder') ?? '';
    add('1. Ô tìm tìm cả bản ghi', /bản ghi|record/i.test(ph) ? 'PASS' : 'FAIL', '.bz-msearch input[placeholder]', ph || '(rỗng)');
    const before = document.activeElement;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    const focused = document.activeElement === box;
    add('2. Ctrl K vào ô tìm', focused ? 'PASS' : 'FAIL', 'window keydown Ctrl+K', focused ? 'con trỏ ở ô tìm' : 'con trỏ không vào ô');
    if (before && before !== box && typeof before.focus === 'function') before.focus(); else box.blur();
  }

  try {
    // xác thực như các self-check khác: phiên (bearer trong sessionStorage) hoặc khoá app mẫu trong <meta name="vi-du-key">; không in khoá / token
    const token = sessionStorage.getItem('bizcity.accessToken');
    const key = document.querySelector('meta[name="vi-du-key"]')?.content;
    const auth = token ? { authorization: `Bearer ${token}` } : key && !key.startsWith('__') ? { 'x-api-key': key } : {};
    const r = await fetch(`/api/v1/search?q=${encodeURIComponent(q)}&limit=3`, { credentials: 'same-origin', headers: { accept: 'application/json', ...auth } });
    if (r.status === 401) add('3. Lõi tìm bản ghi', 'SKIP', 'GET /api/v1/search', '401 — chưa đăng nhập / phiên hết');
    else if (r.status === 403) add('3. Lõi tìm bản ghi', 'SKIP', 'GET /api/v1/search', '403 — người xem không có quyền documents:read');
    else if (r.status === 404) add('3. Lõi tìm bản ghi', 'FAIL', 'GET /api/v1/search', '404 — app chưa gắn SEARCH_ACTIONS (core.search.query)');
    else {
      const body = await r.json().catch(() => null);
      const groups = body?.data?.groups ?? body?.groups;
      if (!r.ok || !Array.isArray(groups)) add('3. Lõi tìm bản ghi', 'FAIL', 'GET /api/v1/search', `HTTP ${r.status} · ${body?.error?.code ?? 'không có groups'}`);
      else {
        const n = groups.reduce((s, g) => s + (g.items?.length ?? 0), 0);
        add('3. Lõi tìm bản ghi', 'PASS', 'GET /api/v1/search', `q="${q}" · ${groups.length} nguồn · ${n} kết quả · có route: ${groups.reduce((s, g) => s + (g.items ?? []).filter((x) => x.route).length, 0)}`);
        add('4. Nhóm có tên nguồn', groups.every((g) => g.source && g.label) ? 'PASS' : 'FAIL', 'groups[].source,label', groups.map((g) => g.source).slice(0, 4).join(', ') || '(không có nhóm nào khớp)');
      }
    }
  } catch (e) { add('3. Lõi tìm bản ghi', 'FAIL', 'GET /api/v1/search', `mạng: ${String(e?.message ?? e).slice(0, 80)}`); }

  const drop = document.querySelector('.bz-msearch-drop');
  if (!drop) add('5. Danh sách thả', 'SKIP', '.bz-msearch-drop', 'chưa mở — gõ ≥ 2 ký tự vào ô tìm, chờ kết quả, rồi dán lại');
  else {
    const opts = [...drop.querySelectorAll('[role=option]')];
    const blank = opts.filter((b) => !(b.textContent ?? '').trim());
    add('5. Mục chọn được có chữ', blank.length ? 'FAIL' : 'PASS', '.bz-msearch-drop [role=option]', `${opts.length} mục · ${blank.length} mục trống`);
    const off = drop.querySelectorAll('.bz-msearch-off[role=option]').length;
    add('6. Dòng không đường không chọn được', off ? 'FAIL' : 'PASS', '.bz-msearch-off', off ? `${off} dòng mờ lại nhận chọn` : `${drop.querySelectorAll('.bz-msearch-off').length} dòng mờ, không nhận chọn`);
    const sel = drop.querySelectorAll('[aria-selected=true]').length;
    add('7. Đúng một mục đang chọn', opts.length === 0 || sel === 1 ? 'PASS' : 'FAIL', '[aria-selected=true]', `${sel} / ${opts.length}`);
    // [2026-12-09 12:02 AM Johnny Chu - Chu Hoàng Anh] S003-20c — nhóm "Thao tác" (gõ vd "them" để hiện): mỗi lệnh có nhãn và chọn được
    const cmds = [...drop.querySelectorAll('.bz-msearch-cmd [data-cmd]')];
    if (!cmds.length) add('8. Nhóm Thao tác', 'SKIP', '.bz-msearch-cmd', 'không có lệnh nào khớp (gõ "them" / "thêm") hoặc app chưa truyền commands');
    else add('8. Nhóm Thao tác', cmds.every((b) => b.getAttribute('role') === 'option' && (b.textContent ?? '').replace('＋', '').trim()) ? 'PASS' : 'FAIL', '.bz-msearch-cmd [data-cmd]', `${cmds.length} lệnh`);
  }

  console.log(`[tim-ban-ghi.selfcheck] ${location.origin + location.pathname} · ${new Date().toISOString()}`);
  console.table(rows);
  const c = (s) => rows.filter((x) => x.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-003 task=S003-20a surface=${location.pathname} q_len=${q.length} pass=${c('PASS')} failed=${c('FAIL')} skipped=${c('SKIP')}`);
})();
