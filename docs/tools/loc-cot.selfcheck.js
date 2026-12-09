// [2026-12-09 10:24 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 — self-check trình duyệt: lọc ở tiêu đề cột — CHỈ ĐỌC.
//
// Dùng ở đâu: mở một màn danh sách của view framework (vd app mẫu → Đơn nghỉ, có bộ lọc "Từ ngày"), dán cả tệp vào Console.
//   Muốn kiểm cả ô nổi: bấm ▾ ở tiêu đề một cột rồi dán lại. Không bấm, không gõ, không gọi máy chủ, không ghi; chạy lại được.
// Kiểm gì: có nút phễu ở tiêu đề cột lọc được · mỗi nút có nhãn + aria-haspopup · nút sáng (bz-on) ⇔ URL đang có f.<cột>.<phép>
//   · ô nổi (nếu đang mở): một hộp thoại, đúng cột, có ô nhập, ba nút Btn (Bỏ lọc cột này · Huỷ · Áp dụng).
(() => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const list = document.querySelector('.bz-list');
  if (!list) add('0. Màn danh sách', 'SKIP', '.bz-list', 'không ở màn danh sách của view framework');
  else {
    const btns = [...list.querySelectorAll('thead .bz-grid-funnel[data-col]')];
    add('1. Có phễu ở tiêu đề', btns.length ? 'PASS' : 'SKIP', 'thead .bz-grid-funnel[data-col]', btns.length ? `${btns.length} cột` : 'màn không có cột lọc được');
    if (btns.length) {
      const bad = btns.filter((b) => !b.getAttribute('aria-label') || b.getAttribute('aria-haspopup') !== 'dialog');
      add('2. Nhãn + aria-haspopup', bad.length ? 'FAIL' : 'PASS', '[aria-label][aria-haspopup=dialog]', bad.length ? `${bad.length} nút thiếu` : 'đủ');
      const q = new URLSearchParams(location.search.slice(1) + '&' + (location.hash.split('?')[1] ?? '')); // danh sách có thể giữ truy vấn sau # (route hash)
      const urlCols = new Set([...q.keys()].map((k) => /^f\.([^.]+)\./.exec(k)?.[1]).filter(Boolean));
      const off = btns.filter((b) => b.classList.contains('bz-on') !== urlCols.has(b.dataset.col));
      add('3. Sáng ⇔ đang lọc trên URL', off.length ? 'FAIL' : (urlCols.size ? 'PASS' : 'SKIP'), 'URL (search + hash) f.<cột>.*',
        off.length ? `lệch: ${off.map((b) => b.dataset.col).join(', ')}` : urlCols.size ? `${urlCols.size} cột đang lọc` : 'URL chưa lọc cột nào (vẫn khớp) — lọc một cột rồi chạy lại để có PASS');
    }
    const pops = [...document.querySelectorAll('.bz-grid-colpop[role=dialog]')];
    if (!pops.length) add('4. Ô nổi', 'SKIP', '.bz-grid-colpop', 'chưa mở — bấm ▾ ở một tiêu đề rồi dán lại');
    else {
      const p = pops[0], col = p.querySelector('.bz-colflt')?.dataset.col;
      const open = btns.find((b) => b.getAttribute('aria-expanded') === 'true');
      add('4. Ô nổi đúng cột', pops.length === 1 && col && open?.dataset.col === col ? 'PASS' : 'FAIL', '.bz-colflt[data-col]', `${pops.length} ô · cột ${col ?? '?'} · nút mở ${open?.dataset.col ?? '?'}`);
      add('5. Có ô nhập', p.querySelector('input, select') ? 'PASS' : 'FAIL', 'input / select', p.querySelectorAll('input, select').length);
      const fb = [...p.querySelectorAll('footer button')];
      add('6. Ba nút Btn', fb.length === 3 && fb.every((b) => b.classList.contains('bz-btn')) && p.querySelector('[data-act=apply-col].bz-primary') ? 'PASS' : 'FAIL', 'footer button.bz-btn', `${fb.length} nút`);
    }
  }
  console.table(rows);
  const fail = rows.filter((r) => r.status === 'FAIL').length, skip = rows.filter((r) => r.status === 'SKIP').length;
  console.log(`[claude-handoff] Q-DT-2 · loc-cot · surface=${location.pathname} · failed=${fail} · skipped=${skip}`);
})();
