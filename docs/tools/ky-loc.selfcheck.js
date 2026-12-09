// [2026-12-09 08:25 PM Johnny Chu - Chu Hoàng Anh] S003-15c — self-check trình duyệt ô "Kỳ" trong sheet "Tất cả bộ lọc" (mockup f16) — CHỈ ĐỌC.
//
// Dùng ở đâu: mở màn danh sách có bộ lọc ngày (vd app mẫu: Đơn xin nghỉ — "Từ ngày"), bấm "＋ Thêm lọc" để mở sheet "Tất cả bộ lọc", rồi dán cả tệp vào Console.
//   Muốn kiểm khớp kỳ: chọn một kỳ (vd "Đầu tháng đến nay") TRƯỚC khi dán (không cần bấm Áp dụng). Không bấm, không gọi máy chủ, không ghi gì; chạy lại được.
//   Chỉ in số đếm, mã kỳ, ngày đầu / cuối của khoảng (không dữ liệu dòng).
// Kiểm gì: sheet đang mở · mỗi bộ lọc ngày "trong khoảng" có đúng một ô "Kỳ" đứng trước Từ / Đến · ô có đủ 13 lựa chọn (Tuỳ chọn + 12 kỳ của lõi date-model) ·
//   kỳ đang chọn khớp hai ngày theo lịch của máy (tuần từ thứ Hai) · ô kỳ cao ≥ 44 px trên điện thoại.
(() => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const t = new Date(), y = t.getFullYear(), m = t.getMonth(), d = t.getDate(), q = Math.floor(m / 3) * 3, D = (a, b, c) => iso(new Date(a, b, c));
  // [2026-12-09 09:01 PM Johnny Chu - Chu Hoàng Anh] S003-15e — 12 kỳ của lõi (date-model, cùng bộ open-ketoan); "" = Tuỳ chọn
  const want = {
    today: [iso(t), iso(t)], yesterday: [D(y, m, d - 1), D(y, m, d - 1)], 'this-week': [D(y, m, d - ((t.getDay() + 6) % 7)), iso(t)],
    'this-month': [D(y, m, 1), iso(t)], 'full-month': [D(y, m, 1), D(y, m + 1, 0)], 'last-month': [D(y, m - 1, 1), D(y, m, 0)],
    'this-quarter': [D(y, q, 1), iso(t)], 'full-quarter': [D(y, q, 1), D(y, q + 3, 0)], 'last-quarter': [D(y, q - 3, 1), D(y, q, 0)],
    'this-year': [D(y, 0, 1), iso(t)], 'full-year': [D(y, 0, 1), D(y, 11, 31)], 'last-year': [D(y - 1, 0, 1), D(y - 1, 11, 31)],
  };
  const sheet = document.querySelector('.bz-sheet.bz-flt[role=dialog]');
  if (!sheet) add('0. Sheet "Tất cả bộ lọc"', 'SKIP', '.bz-sheet.bz-flt', 'chưa mở — bấm "＋ Thêm lọc" rồi chạy lại');
  else {
    add('0. Sheet "Tất cả bộ lọc"', 'PASS', '.bz-sheet.bz-flt', 'đang mở');
    const ranges = [...sheet.querySelectorAll('.bz-flt-range')].filter((r) => r.querySelector('input[type=date]'));
    if (!ranges.length) add('1. Ô "Kỳ" của bộ lọc ngày', 'SKIP', '.bz-flt-range input[type=date]', 'màn này không có bộ lọc ngày "trong khoảng"');
    ranges.forEach((r, i) => {
      const n = i + 1, sel = r.querySelectorAll('select.bz-flt-period'), s = sel[0];
      const first = r.firstElementChild === s;
      add(`1.${n} Ô "Kỳ"`, sel.length === 1 && first ? 'PASS' : 'FAIL', '.bz-flt-range > select.bz-flt-period', `${sel.length} ô · ${first ? 'đứng trước Từ / Đến' : 'sai vị trí'}`);
      if (!s) return;
      const opts = [...s.options].map((o) => o.value);
      const okOpts = opts.length === 13 && opts[0] === '' && Object.keys(want).every((k) => opts.includes(k));
      add(`2.${n} Lựa chọn`, okOpts ? 'PASS' : 'FAIL', 'select.bz-flt-period option', `${opts.length} lựa chọn`);
      const [a, b] = [...r.querySelectorAll('input[type=date]')].map((x) => x.value);
      const cur = s.value;
      if (want[cur]) add(`3.${n} Kỳ "${cur}" khớp ngày`, want[cur][0] === a && want[cur][1] === b ? 'PASS' : 'FAIL', 'input[type=date]', `ô ${a}..${b} · lịch máy ${want[cur].join('..')}`);
      else if (a || b) add(`3.${n} Tuỳ chọn`, Object.values(want).some(([x, z]) => x === a && z === b) ? 'FAIL' : 'PASS', 'input[type=date]', `ngày gõ tay ${a || '·'}..${b || '·'} — khớp một kỳ mà ô vẫn "Tuỳ chọn" là FAIL`);
      else add(`3.${n} Chưa chọn kỳ`, 'SKIP', 'input[type=date]', 'chọn một kỳ rồi chạy lại để kiểm khớp ngày');
      if (matchMedia('(max-width:640px)').matches) {
        const h = s.getBoundingClientRect().height;
        add(`4.${n} Điện thoại`, h >= 44 ? 'PASS' : 'FAIL', 'select.bz-flt-period', `cao ${Math.round(h)} px`);
      } else add(`4.${n} Điện thoại`, 'SKIP', '@media (max-width:640px)', 'màn rộng — thu cửa sổ ≤ 640 px để kiểm');
    });
  }
  console.table(rows);
  const fail = rows.filter((r) => r.status === 'FAIL').length, skip = rows.filter((r) => r.status === 'SKIP').length;
  console.log(`[claude-handoff] S003-15c · ky-loc · surface=${location.pathname} · sheet=${sheet ? 'open' : 'closed'} · failed=${fail} · skipped=${skip}`);
})();
