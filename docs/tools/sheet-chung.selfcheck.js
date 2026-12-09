// [2026-12-09 09:33 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2a — self-check trình duyệt: mọi sheet đang mở có cùng hành vi (ui-kit useSheetBehavior) — CHỈ ĐỌC.
//
// Dùng ở đâu: mở MỘT sheet rồi dán cả tệp vào Console — sheet của view framework (vd "＋ Thêm lọc", "+ Thêm", "Sửa" trên app mẫu) HOẶC sheet ui-kit
//   (vd "Mời người dùng", màn Cài đặt). Không bấm, không gõ, không gọi máy chủ, không ghi gì; chạy lại được. Chỉ in tên lớp, vai trò, số đếm.
// Kiểm gì: đúng một hộp thoại modal đang mở · trang bị khoá cuộn · con trỏ đang ở ô nhập đầu của sheet (khi sheet có ô) · hộp thoại có nhãn · nút đầu / chân là ui-kit `Btn` (2b).
(() => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const dialogs = [...document.querySelectorAll('.bz-sheet-overlay [role=dialog][aria-modal=true], .bz-overlay > .bz-panel[role=dialog][aria-modal=true]')];
  if (!dialogs.length) add('0. Sheet đang mở', 'SKIP', '[role=dialog][aria-modal=true]', 'chưa mở sheet nào — mở một sheet rồi chạy lại');
  else {
    const d = dialogs[dialogs.length - 1];
    const kind = d.closest('.bz-sheet-overlay') ? 'view framework (SheetFrame)' : 'ui-kit Sheet';
    add('0. Sheet đang mở', dialogs.length === 1 ? 'PASS' : 'FAIL', kind, `${dialogs.length} hộp thoại modal`);
    add('1. Có nhãn', d.getAttribute('aria-label') ? 'PASS' : 'FAIL', '[aria-label]', d.getAttribute('aria-label') ? 'có' : 'thiếu nhãn');
    add('2. Khoá cuộn trang', document.body.style.overflow === 'hidden' ? 'PASS' : 'FAIL', 'body.style.overflow', document.body.style.overflow || '(trống)');
    const first = d.querySelector('input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])');
    if (!first) add('3. Con trỏ vào ô đầu', 'SKIP', 'input / select / textarea', 'sheet không có ô nhập');
    else {
      const here = d.contains(document.activeElement);
      add('3. Con trỏ vào ô đầu', document.activeElement === first ? 'PASS' : here ? 'SKIP' : 'FAIL', 'document.activeElement',
        document.activeElement === first ? 'đang ở ô đầu' : here ? 'con trỏ đã dời sang ô khác trong sheet (người dùng đã bấm) — mở lại sheet rồi dán ngay' : 'con trỏ ở ngoài sheet');
    }
    // [2026-12-09 09:49 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2b — nút đầu / chân sheet là ui-kit Btn (lớp bz-btn)
    // ui-kit Sheet: chỉ nút đầu (chân là nút của app); sheet view framework: cả đầu lẫn chân
    const btns = [...d.querySelectorAll(d.closest('.bz-sheet-overlay') ? 'header button, footer button' : ':scope > header button')];
    if (!btns.length) add('4. Nút là Btn', 'SKIP', 'header / footer button', 'sheet không có nút đầu / chân');
    else {
      const raw = btns.filter((b) => !b.classList.contains('bz-btn'));
      add('4. Nút là Btn', raw.length ? 'FAIL' : 'PASS', 'header / footer button.bz-btn', raw.length ? `${raw.length}/${btns.length} nút thô` : `${btns.length} nút`);
    }
  }
  console.table(rows);
  const fail = rows.filter((r) => r.status === 'FAIL').length, skip = rows.filter((r) => r.status === 'SKIP').length;
  console.log(`[claude-handoff] Q-DT-5 2a/2b · sheet-chung · surface=${location.pathname} · failed=${fail} · skipped=${skip}`);
})();
