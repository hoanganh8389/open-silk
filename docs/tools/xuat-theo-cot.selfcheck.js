// [2026-12-09 10:59 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột (doc 43 §4) — self-check trình duyệt: menu Xuất nói đúng số cột đang hiện — CHỈ ĐỌC.
//
// Dùng ở đâu: màn danh sách có nút Xuất (app mẫu → Tài sản). Ẩn một cột bằng "Cột", mở menu "Xuất ▾" rồi dán cả tệp vào Console.
//   Sau khi bấm Xuất (bạn tự bấm), dán lại để đọc câu báo. Script không bấm, không gõ, không gọi máy chủ, không ghi; chạy lại được.
// Kiểm gì: có nút Xuất · đang ẩn cột ⇔ có câu "Xuất N / M cột đang hiện" · N = số cột đang hiện trên bảng · câu báo sau khi xuất (nếu có) đọc được.
(() => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const list = document.querySelector('.bz-list');
  const exp = list?.querySelector('.bz-export');
  if (!list) add('0. Màn danh sách', 'SKIP', '.bz-list', 'không ở màn danh sách của view framework');
  else if (!exp) add('0. Nút Xuất', 'SKIP', '.bz-export', 'màn không có Xuất (hoặc thiếu quyền xuất) — mở menu Xuất rồi dán lại');
  else {
    add('0. Nút Xuất', 'PASS', '.bz-export', 'có');
    const heads = list.querySelectorAll('thead tr:not(.bz-grid-bands):not(.bz-grid-filter) th[scope=col]:not(.bz-grid-sel)').length;
    const opts = [...list.querySelectorAll('.bz-grid-drop label.bz-grid-opt')];
    const total = opts.length || null;
    const hint = list.querySelector('.bz-export-cols');
    if (total === null) add('1. Câu N / M cột', hint ? 'PASS' : 'SKIP', '.bz-export-cols', hint ? `có: N=${hint.dataset.cols}` : 'mở "Cột" để biết tổng số cột rồi dán lại');
    else {
      const hidden = total - heads;
      if (!hidden) add('1. Không ẩn ⇒ không có câu', hint ? 'FAIL' : 'PASS', '.bz-export-cols', hint ? 'có câu dù không ẩn cột' : 'đúng');
      else add('1. Ẩn cột ⇒ câu N / M', hint && Number(hint.dataset.cols) === heads ? 'PASS' : 'FAIL', '.bz-export-cols[data-cols]', hint ? `N=${hint.dataset.cols}, bảng hiện ${heads}/${total}` : 'thiếu câu (menu Xuất có đang mở?)');
    }
    const note = list.querySelector('.bz-export-note');
    add('2. Câu báo sau khi xuất', note ? 'PASS' : 'SKIP', '.bz-export-note[role=status]', note ? note.textContent : 'chưa xuất, hoặc lõi đã xuất đúng cột (không có câu)');
  }
  console.table(rows);
  const fail = rows.filter((r) => r.status === 'FAIL').length, skip = rows.filter((r) => r.status === 'SKIP').length;
  console.log(`[claude-handoff] xuat-theo-cot · surface=${location.pathname} · failed=${fail} · skipped=${skip}`);
})();
