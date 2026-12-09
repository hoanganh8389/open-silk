// [2026-12-10 12:06 AM Johnny Chu - Chu Hoàng Anh] S003-9 — self-check trình duyệt: màn "Việc của tôi" (MyTasks) — CHỈ ĐỌC.
//
// Dùng ở đâu: app mẫu → menu "Việc của tôi" (#/viec-cua-toi). Đợi danh sách hiện rồi dán cả tệp vào Console.
//   Không bấm Xong, không gọi máy chủ, không ghi; chạy lại được. Chỉ in số đếm (không in tiêu đề việc).
// Kiểm gì: màn đã vẽ (không kẹt đang tải / lỗi) · việc quá hạn đứng trước việc chưa quá hạn · mỗi việc có nút Xong (data-act="task-done")
//   · dòng phụ của việc quá hạn có màu khác dòng thường (kiểu screen-css nạp) · mỗi việc có liên kết mở bản ghi.
(() => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const sec = document.querySelector('section.bz-tasks');
  if (!sec) add('0. Màn đã mở', 'SKIP', 'section.bz-tasks', 'chưa ở màn Việc của tôi — mở #/viec-cua-toi rồi dán lại');
  else {
    const busy = sec.querySelector('[aria-busy=true], .bz-loading'), bad = sec.querySelector('[role=alert]');
    add('0. Màn đã vẽ', bad ? 'FAIL' : busy ? 'SKIP' : 'PASS', 'section.bz-tasks [role=alert] / .bz-loading', bad ? bad.textContent : busy ? 'đang tải — đợi rồi dán lại' : 'đã vẽ');
    const items = [...sec.querySelectorAll('li.bz-task')];
    if (!items.length) add('1. Có việc', 'SKIP', 'li.bz-task', sec.querySelector('.bz-empty') ? 'chưa có việc đang mở — giao một việc (core.task.create) rồi dán lại' : 'không thấy danh sách');
    else {
      const over = items.map((li) => li.classList.contains('bz-overdue'));
      const firstLate = over.indexOf(false), lastOver = over.lastIndexOf(true);
      add('1. Quá hạn lên đầu', lastOver < 0 || firstLate < 0 || lastOver < firstLate ? 'PASS' : 'FAIL', 'li.bz-task.bz-overdue', `${over.filter(Boolean).length} quá hạn / ${items.length} việc`);
      const noDone = items.filter((li) => !li.querySelector('[data-act="task-done"]'));
      add('2. Nút Xong mỗi việc', noDone.length ? 'FAIL' : 'PASS', '[data-act="task-done"]', noDone.length ? `${noDone.length} việc thiếu` : 'đủ');
      const noLink = items.filter((li) => !li.querySelector('button.bz-link'));
      add('3. Mở bản ghi', noLink.length ? 'FAIL' : 'PASS', 'li.bz-task button.bz-link', noLink.length ? `${noLink.length} việc thiếu` : 'đủ');
      const late = sec.querySelector('li.bz-overdue .bz-meta'), norm = sec.querySelector('li.bz-task:not(.bz-overdue) .bz-meta');
      if (!late || !norm) add('4. Màu việc quá hạn', 'SKIP', '.bz-overdue .bz-meta', 'cần cả việc quá hạn lẫn việc thường để so');
      else add('4. Màu việc quá hạn', getComputedStyle(late).color !== getComputedStyle(norm).color ? 'PASS' : 'FAIL', '.bz-overdue .bz-meta', 'so màu với dòng thường');
    }
  }
  console.table(rows);
  const fail = rows.filter((r) => r.status === 'FAIL').length, skip = rows.filter((r) => r.status === 'SKIP').length;
  console.log(`[claude-handoff] S003-9 · viec-cua-toi · surface=${location.pathname}${location.hash} · failed=${fail} · skipped=${skip}`);
})();
