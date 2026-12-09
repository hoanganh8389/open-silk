// [2026-12-09 09:21 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 — self-check trình duyệt chân danh sách "Đang xem X / Y" · Mỗi lần tải · Về đầu (PHASE-005 · 42) — CHỈ ĐỌC.
//
// Dùng ở đâu: màn danh sách bất kỳ của web-shell có dữ liệu (vd app mẫu: Nhân viên). Muốn kiểm tổng: bấm "Đếm tổng" rồi dán. Muốn kiểm Về đầu: bấm "Tải thêm" rồi dán.
//   Muốn kiểm cỡ trang: chọn "Mỗi lần tải" 25 rồi dán. Dán cả tệp vào Console. Không bấm, không gọi máy chủ, không ghi gì; chạy lại được. Chỉ in số đếm và tham số URL.
// Kiểm gì: có chân danh sách khi có dòng · số "Đang xem" = số dòng đang vẽ · cỡ trang khớp URL (limit, mặc định 50) · đã đếm ⇒ tổng ≥ số đang xem và không còn nút Đếm ·
//   "Về đầu" có khi và chỉ khi đã tải quá một trang · không có ô số trang (giữ con trỏ) · điện thoại: nút / ô chọn cao ≥ 44 px.
(() => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const list = document.querySelector('.bz-list');
  const params = new URLSearchParams(location.search);
  const raw = `${location.search}&${decodeURIComponent(location.hash)}&${[...params.values()].join('&')}`;
  const lim = Number((/(?:^|[?&])limit=(\d+)(?:&|$)/.exec(raw) || [])[1] || 50);
  if (!list) add('0. Màn danh sách', 'SKIP', '.bz-list', 'mở màn danh sách rồi chạy lại');
  else {
    const body = list.querySelectorAll('.bz-grid-table tbody tr.bz-grid-row');
    const foot = list.querySelector('.bz-list-foot');
    const virt = !!list.querySelector('.bz-grid-spacer'); // bảng ảo hoá: chỉ vẽ phần nhìn thấy ⇒ không so số dòng vẽ
    if (!body.length) add('1. Chân danh sách', foot ? 'FAIL' : 'SKIP', '.bz-list-foot', foot ? 'danh sách rỗng mà vẫn có chân' : 'danh sách rỗng — mở màn có dữ liệu');
    else if (!foot) add('1. Chân danh sách', 'FAIL', '.bz-list-foot', 'có dòng mà không có chân (web-shell cũ?)');
    else {
      add('1. Chân danh sách', 'PASS', '.bz-list-foot', `${body.length} dòng đang vẽ`);
      const view = foot.querySelector('.bz-viewing');
      const nums = (view?.textContent ?? '').match(/[\d.,]+/g)?.map((x) => Number(x.replace(/[.,]/g, ''))) ?? [];
      if (virt) add('2. Đang xem = số dòng', 'SKIP', '.bz-grid-spacer', `bảng ảo hoá (chữ ${nums[0] ?? '?'}) — chọn Mỗi lần tải 25 để kiểm`);
      else add('2. Đang xem = số dòng', nums[0] === body.length ? 'PASS' : 'FAIL', '.bz-viewing', `chữ ${nums[0] ?? '?'} · vẽ ${body.length}`);
      const sel = foot.querySelector('.bz-page-size select');
      add('3. Cỡ trang khớp URL', sel && Number(sel.value) === lim ? 'PASS' : 'FAIL', '.bz-page-size select', `ô ${sel?.value ?? '-'} · URL ${lim}`);
      const tot = view?.dataset.total;
      if (!tot) add('4. Tổng', foot.querySelector('.bz-count-btn') ? 'SKIP' : 'FAIL', '.bz-count-btn', 'chưa đếm — bấm "Đếm tổng" rồi chạy lại để kiểm');
      else add('4. Tổng', Number(tot) >= (nums[0] ?? body.length) && !foot.querySelector('.bz-count-btn') ? 'PASS' : 'FAIL', '[data-total]', `tổng ${tot} · đang xem ${body.length}`);
      const top = !!foot.querySelector('.bz-top');
      const loaded = nums[0] ?? body.length;
      add('5. Về đầu', top === loaded > lim ? 'PASS' : 'FAIL', '.bz-top', `${top ? 'có' : 'không'} nút · ${loaded} dòng / trang ${lim}`);
      add('6. Không số trang', list.querySelector('.bz-pager, [aria-label*="Trang"], [aria-label*="page" i]') ? 'FAIL' : 'PASS', '.bz-pager', 'giữ con trỏ (Q-DT-1)');
      if (matchMedia('(max-width:640px)').matches) {
        const low = [...foot.querySelectorAll('button, select')].filter((x) => x.getBoundingClientRect().height < 44).length;
        add('7. Điện thoại', low ? 'FAIL' : 'PASS', '.bz-list-foot button, select', `${low} nút / ô thấp hơn 44 px`);
      } else add('7. Điện thoại', 'SKIP', '@media (max-width:640px)', 'màn rộng — thu cửa sổ ≤ 640 px để kiểm');
    }
  }
  console.table(rows);
  const fail = rows.filter((r) => r.status === 'FAIL').length, skip = rows.filter((r) => r.status === 'SKIP').length;
  console.log(`[claude-handoff] Q-DT-1 · dang-xem · surface=${location.pathname} · limit=${lim} · failed=${fail} · skipped=${skip}`);
})();
