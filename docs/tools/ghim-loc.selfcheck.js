// [2026-12-09 08:36 PM Johnny Chu - Chu Hoàng Anh] S003-15d — self-check trình duyệt "📌 Ghim bên trái" của ngăn "Tất cả bộ lọc" (mockup f16) — CHỈ ĐỌC.
//
// Dùng ở đâu: màn danh sách có bộ lọc (vd app mẫu: Đơn xin nghỉ, Tài sản). Kiểm hai trạng thái:
//   (a) chưa ghim: bấm "＋ Thêm lọc" để mở sheet rồi dán — sheet phải có nút "📌 Ghim bên trái" (màn rộng);
//   (b) đã ghim: bấm nút ghim, đóng mở lại trang (F5) rồi dán — ngăn phải đứng bên trái, không phủ bảng.
//   Dán cả tệp vào Console. Không bấm, không gọi máy chủ, không ghi gì (chỉ ĐỌC khoá localStorage "bizcity.filters.pinned", không phải bí mật). Chạy lại được.
// Kiểm gì: lựa chọn ghim của máy khớp màn · ngăn ghim không phải hộp thoại (không aria-modal, không lớp phủ) · ngăn không đè lên bảng ·
//   sheet thường có nút ghim · điện thoại (≤ 640 px): không có ngăn ghim, không có nút ghim.
(() => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  let saved = null;
  try { saved = localStorage.getItem('bizcity.filters.pinned'); } catch { saved = null; }
  const wide = matchMedia('(min-width: 641px)').matches;
  const list = document.querySelector('.bz-list');
  if (!list) add('0. Màn danh sách', 'SKIP', '.bz-list', 'mở màn danh sách rồi chạy lại');
  else {
    add('0. Màn danh sách', 'PASS', '.bz-list', `màn ${wide ? 'rộng' : 'hẹp (điện thoại)'} · máy nhớ ghim = ${saved ?? '(chưa đặt)'}`);
    const hasFilters = !!list.querySelector('.bz-chip-add');
    const pane = list.querySelector('.bz-flt.bz-flt-pinned');
    const shown = pane && getComputedStyle(pane).display !== 'none';
    if (!hasFilters) add('1. Ngăn ghim', 'SKIP', '.bz-chip-add', 'màn này không có bộ lọc');
    else if (!wide) add('1. Điện thoại không ghim', shown ? 'FAIL' : 'PASS', '.bz-flt-pinned', shown ? 'ngăn ghim vẫn hiện trên màn hẹp' : 'không có ngăn ghim');
    else if (saved === '1') {
      add('1. Ghim khớp lựa chọn của máy', shown && list.classList.contains('bz-has-pin') ? 'PASS' : 'FAIL', '.bz-list.bz-has-pin > .bz-flt-pinned', shown ? 'ngăn đang hiện' : 'máy nhớ ghim mà không thấy ngăn');
      if (shown) {
        add('2. Không phải hộp thoại', pane.getAttribute('role') === 'region' && !pane.hasAttribute('aria-modal') && !document.querySelector('.bz-sheet-overlay .bz-flt-pinned') ? 'PASS' : 'FAIL', '[role=region]', `role=${pane.getAttribute('role')}`);
        const grid = list.querySelector('.bz-grid, table');
        if (!grid) add('3. Không đè bảng', 'SKIP', '.bz-grid', 'danh sách chưa có bảng (rỗng / đang tải)');
        else { const a = pane.getBoundingClientRect(), b = grid.getBoundingClientRect(); add('3. Không đè bảng', a.right <= b.left + 1 ? 'PASS' : 'FAIL', 'ngăn ↔ bảng', `ngăn kết thúc ${Math.round(a.right)} px · bảng bắt đầu ${Math.round(b.left)} px`); }
        const un = pane.querySelector('.bz-flt-pin[data-act=unpin]');
        add('4. Nút "Bỏ ghim"', un ? 'PASS' : 'FAIL', '.bz-flt-pin[data-act=unpin]', un ? 'có' : 'không thấy');
      }
    } else add('1. Ghim khớp lựa chọn của máy', shown ? 'FAIL' : 'PASS', '.bz-flt-pinned', shown ? 'chưa ghim mà ngăn vẫn hiện' : 'chưa ghim ⇒ không có ngăn');
  }
  const sheet = document.querySelector('.bz-sheet-overlay .bz-sheet.bz-flt[role=dialog]');
  if (!sheet) add('5. Nút ghim trên sheet', 'SKIP', '.bz-sheet.bz-flt[role=dialog]', 'sheet chưa mở — bấm "＋ Thêm lọc" rồi chạy lại');
  else {
    const b = sheet.querySelector('.bz-flt-pin[data-act=pin]');
    const vis = b && getComputedStyle(b).display !== 'none';
    add('5. Nút ghim trên sheet', wide ? (vis ? 'PASS' : 'FAIL') : (vis ? 'FAIL' : 'PASS'), '.bz-flt-pin[data-act=pin]', wide ? (vis ? 'có nút "📌 Ghim bên trái"' : 'màn rộng mà không có nút') : (vis ? 'điện thoại mà vẫn có nút' : 'điện thoại: ẩn nút'));
  }
  console.table(rows);
  const fail = rows.filter((r) => r.status === 'FAIL').length, skip = rows.filter((r) => r.status === 'SKIP').length;
  console.log(`[claude-handoff] S003-15d · ghim-loc · surface=${location.pathname} · layout=${wide ? 'wide' : 'phone'} · pinned=${saved ?? 'unset'} · failed=${fail} · skipped=${skip}`);
})();
