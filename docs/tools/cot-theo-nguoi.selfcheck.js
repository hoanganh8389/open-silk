// [2026-12-09 10:35 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 — self-check trình duyệt: cột ẩn của danh sách lưu theo NGƯỜI — CHỈ ĐỌC.
//
// Dùng ở đâu: app mẫu (trang truyền columnsKey 'vidu.cot_an') → màn danh sách Tài sản. Bấm "Cột", bỏ tích một cột, ĐỂ NGUYÊN hộp chọn cột mở rồi dán cả tệp vào Console.
//   Kiểm "theo người": đăng nhập cùng tài khoản trên trình duyệt / máy KHÁC (hoặc cửa sổ ẩn danh), mở cùng màn, dán lại — cột đó phải vẫn ẩn.
//   Không bấm, không gõ, không gọi máy chủ, không ghi; chạy lại được. Chỉ in số đếm và tên cột.
// Kiểm gì: có bảng + nút Cột · không có câu "Chưa lưu được cột" · cột bỏ tích trong hộp chọn = cột vắng khỏi tiêu đề.
(() => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const list = document.querySelector('.bz-list');
  if (!list) add('0. Màn danh sách', 'SKIP', '.bz-list', 'không ở màn danh sách của view framework');
  else {
    const chooser = list.querySelector('.bz-grid-chooser');
    add('1. Có nút Cột', chooser ? 'PASS' : 'FAIL', '.bz-grid-chooser', chooser ? 'có' : 'thiếu');
    const err = list.querySelector('.bz-col-err');
    add('2. Lưu cột không lỗi', err ? 'FAIL' : 'PASS', '.bz-col-err[role=alert]', err ? err.textContent : 'không có câu lỗi');
    const drop = chooser?.querySelector('.bz-grid-drop');
    if (!drop) add('3. Cột ẩn = bỏ tích', 'SKIP', '.bz-grid-drop', 'hộp chọn cột chưa mở — bấm "Cột" rồi dán lại');
    else {
      const off = [...drop.querySelectorAll('label.bz-grid-opt')].filter((l) => !l.querySelector('input')?.checked).map((l) => l.textContent.trim());
      const heads = new Set([...list.querySelectorAll('thead tr:not(.bz-grid-bands):not(.bz-grid-filter) th[scope=col]')].map((th) => (th.querySelector('.bz-grid-sort')?.textContent ?? th.firstChild?.textContent ?? '').replace(/ [↑↓]\d*$/, '').trim()));
      const shown = off.filter((x) => heads.has(x));
      add('3. Cột ẩn = bỏ tích', shown.length ? 'FAIL' : off.length ? 'PASS' : 'SKIP', 'label.bz-grid-opt ⇄ thead th',
        shown.length ? `bỏ tích mà vẫn hiện: ${shown.join(', ')}` : off.length ? `${off.length} cột ẩn` : 'chưa ẩn cột nào — bỏ tích một cột rồi dán lại');
    }
  }
  console.table(rows);
  const fail = rows.filter((r) => r.status === 'FAIL').length, skip = rows.filter((r) => r.status === 'SKIP').length;
  console.log(`[claude-handoff] Q-DT-6 · cot-theo-nguoi · surface=${location.pathname} · failed=${fail} · skipped=${skip}`);
})();
