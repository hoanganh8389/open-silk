// [2026-12-08 09:56 PM Johnny Chu - Chu Hoàng Anh] S003-15a — self-check trình duyệt "Lưu trữ / Khôi phục" trên màn thực thể (ListScreen / DetailScreen của web-shell) — CHỈ ĐỌC.
//
// Dùng ở đâu: mở màn danh sách HOẶC chi tiết của một thực thể lưu trữ được (vd app mẫu: Nhân viên, Đơn xin nghỉ, Tài sản), đăng nhập người có quyền ghi.
//   Muốn kiểm phạm vi Đã lưu trữ: bấm "Đã lưu trữ" trên hàng chip rồi dán. Muốn kiểm hộp hỏi: bấm "Lưu trữ…" (KHÔNG bấm nút xác nhận) rồi dán.
//   Dán cả tệp vào Console. Không bấm, không gọi máy chủ, không ghi gì; chạy lại bao nhiêu lần cũng được. Chỉ in số đếm, data-act / data-scope, tham số URL (không dữ liệu dòng).
// Kiểm gì: nhóm "Đang dùng / Đã lưu trữ" có đúng một nút đang chọn và khớp URL (f.archived_at.null=false) · không có chip "Lưu trữ lúc" · ở chi tiết: đúng một trong
//   "Lưu trữ…" / "Khôi phục" theo nhãn "Đã lưu trữ", không còn nút thô "Lưu trữ / khôi phục …" gọi thẳng không hỏi · hộp hỏi (nếu mở) là hộp giữa màn, có câu hệ quả, có nút huỷ.
(async () => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  for (let i = 0; i < 20 && document.querySelector('.bz-state.bz-loading,[aria-busy="true"]'); i++) await sleep(250);
  const params = new URLSearchParams(location.search);
  // URL của app có thể lồng tuyến danh sách trong tham số khác (vd ?r=/x?…) hoặc trong hash ⇒ tìm chuỗi tham số ở cả ba chỗ
  const raw = `${location.search}&${decodeURIComponent(location.hash)}&${[...params.values()].join('&')}`;
  const wantArchived = /(^|[?&])f\.archived_at\.null=false(&|$)/.test(raw);

  const list = document.querySelector('.bz-list');
  const detail = document.querySelector('.bz-detail');
  if (!list && !detail) add('0. Màn thực thể', 'SKIP', '.bz-list / .bz-detail', 'không thấy màn danh sách / chi tiết — mở màn rồi chạy lại');
  else add('0. Màn thực thể', 'PASS', list ? '.bz-list' : '.bz-detail', list ? 'danh sách' : 'chi tiết');

  if (list) {
    const scope = list.querySelector('.bz-scope[role=group]');
    if (!scope) add('1. Nhóm Đang dùng / Đã lưu trữ', 'SKIP', '.bz-scope', 'màn này không lưu trữ được (lõi không gửi list.archived) hoặc chưa cập nhật web-shell');
    else {
      const pressed = [...scope.querySelectorAll('button[aria-pressed=true]')].map((b) => b.dataset.scope);
      add('1. Nhóm Đang dùng / Đã lưu trữ', pressed.length === 1 ? 'PASS' : 'FAIL', '.bz-scope button[aria-pressed]', `đang chọn: ${pressed.join(',') || 'không nút nào'}`);
      const want = wantArchived ? 'archived' : 'active';
      add('2. Phạm vi khớp URL', pressed[0] === want ? 'PASS' : 'FAIL', 'f.archived_at.null', `URL ⇒ ${want} · nút ⇒ ${pressed[0] ?? '-'}`);
    }
    const chipBad = [...list.querySelectorAll('.bz-chips .bz-chip')].filter((c) => /archived_at|Lưu trữ lúc|Archived at/i.test(c.textContent ?? ''));
    add('3. Không có chip "Lưu trữ lúc"', chipBad.length ? 'FAIL' : 'PASS', '.bz-chips .bz-chip', chipBad.length ? `${chipBad.length} chip lộ cột hệ thống` : 'phạm vi không thành chip');
    // [2026-12-09 07:58 PM Johnny Chu - Chu Hoàng Anh] S003-15b — thanh công cụ f15 (Thêm | Nạp · Xuất · Nhập) và nút lưu trữ hàng loạt (chọn dòng trước khi dán để kiểm 3c)
    const tb = list.querySelector('.bz-tb-actions');
    if (!tb) add('3a. Thanh công cụ f15', 'FAIL', '.bz-tb-actions', 'không thấy nhóm nút chuẩn (web-shell cũ?)');
    else {
      const order = ['.bz-primary', '.bz-tb-sep', '[data-act=reload]', '.bz-tb-menu,.bz-export', '.bz-import'].map((s) => { const el = tb.querySelector(s); return el ? [...tb.querySelectorAll('*')].indexOf(el) : -1; });
      const present = order.filter((p) => p >= 0);
      const ok = present.every((p, i) => i === 0 || p > present[i - 1]) && order[2] >= 0;
      add('3a. Thanh công cụ f15', ok ? 'PASS' : 'FAIL', '.bz-tb-actions', `thứ tự ${order.map((p) => (p >= 0 ? '✓' : '·')).join('')} (Thêm · vạch · Nạp · Xuất · Nhập)`);
    }
    const bulk = list.querySelector('.bz-bulk');
    if (!bulk) add('3c. Nút lưu trữ hàng loạt', 'SKIP', '.bz-bulk', 'chưa chọn dòng nào (hoặc màn không có thao tác hàng loạt)');
    else {
      const raw = [...bulk.querySelectorAll('button')].filter((b) => /^(Lưu trữ \/ khôi phục|Archive \/ restore)/i.test((b.textContent ?? '').trim()));
      add('3c. Nút lưu trữ hàng loạt', raw.length ? 'FAIL' : 'PASS', '.bz-bulk button', raw.length ? 'còn nhãn thô gọi thẳng không hỏi' : `${bulk.querySelectorAll('[data-act=archive],[data-act=restore]').length} nút lưu trữ / khôi phục theo phạm vi`);
    }
  }

  if (detail) {
    const head = detail.querySelector(':scope > header');
    const a = head?.querySelectorAll('button[data-act=archive]').length ?? 0;
    const r = head?.querySelectorAll('button[data-act=restore]').length ?? 0;
    const badge = !!head?.querySelector('.bz-badge');
    if (!a && !r) add('4. Nút Lưu trữ… / Khôi phục', 'SKIP', 'header [data-act]', 'màn này không có action lưu trữ (hoặc người xem không có quyền ghi)');
    else {
      const ok = a + r === 1 && (badge ? r === 1 : a === 1);
      add('4. Nút Lưu trữ… / Khôi phục', ok ? 'PASS' : 'FAIL', 'header [data-act=archive|restore]', `archive ${a} · restore ${r} · nhãn Đã lưu trữ ${badge ? 'có' : 'không'}`);
    }
    const rawBtn = [...(head?.querySelectorAll('button') ?? [])].filter((b) => !b.dataset.act && /^(Lưu trữ \/ khôi phục|Archive \/ restore)/i.test((b.textContent ?? '').trim()));
    add('5. Không còn nút thô gọi thẳng', rawBtn.length ? 'FAIL' : 'PASS', 'header button', rawBtn.length ? 'còn nút "Lưu trữ / khôi phục …" không hỏi xác nhận' : 'mọi lưu trữ đi qua hộp hỏi');
  }

  const dlg = document.querySelector('.bz-overlay-center [role=alertdialog]');
  if (!dlg) add('6. Hộp hỏi lưu trữ', 'SKIP', '.bz-overlay-center', 'chưa mở — bấm "Lưu trữ…" (không xác nhận) rồi chạy lại');
  else {
    const text = (dlg.querySelector('.bz-body,p,section > div')?.textContent ?? dlg.textContent ?? '').trim();
    const btns = dlg.querySelectorAll('footer button').length;
    add('6. Hộp hỏi lưu trữ', text.length > 20 && btns >= 2 ? 'PASS' : 'FAIL', '[role=alertdialog]', `câu hệ quả ${text.length} ký tự · ${btns} nút`);
  }

  console.log(`[luu-tru.selfcheck] ${location.origin + location.pathname} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((x) => x.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-003 task=S003-15a surface=${location.pathname} view=${list ? 'list' : detail ? 'detail' : 'none'} scope=${wantArchived ? 'archived' : 'active'} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
