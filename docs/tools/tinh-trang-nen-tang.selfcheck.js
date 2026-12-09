// [2026-12-09 11:39 PM Johnny Chu - Chu Hoàng Anh] S003-13 — self-check trình duyệt: màn "Tình trạng nền tảng" (mockup web-shell f5) — CHỈ ĐỌC.
//
// Dùng ở đâu: app mẫu → menu "Tình trạng nền tảng" (#/tinh-trang). Đợi bảng hiện rồi dán cả tệp vào Console.
//   Không bấm, không gõ, không gọi máy chủ, không ghi; chạy lại được. Chỉ in số đếm và mã mục.
// Kiểm gì: màn đã vẽ (không kẹt đang tải / lỗi) · mỗi app một thẻ % (0–100) · bảng có cột cho từng app · mọi ô mức là 0–4 · ô mức có bằng chứng khi trỏ · chú giải đủ 5 mức.
(() => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const ps = document.querySelector('.bz-ps');
  if (!ps) add('0. Màn đã mở', 'SKIP', '.bz-ps', 'chưa ở màn Tình trạng nền tảng — mở #/tinh-trang rồi dán lại');
  else {
    const busy = ps.querySelector('[aria-busy=true]'), bad = ps.querySelector('[role=alert]');
    add('0. Màn đã vẽ', bad ? 'FAIL' : busy ? 'SKIP' : 'PASS', '.bz-ps [role=alert] / [aria-busy]', bad ? bad.textContent : busy ? 'đang tải — đợi rồi dán lại' : 'đã vẽ');
    const table = ps.querySelector('.bz-ps-table');
    if (table) {
      const apps = [...table.querySelectorAll('thead th.bz-ps-lvcol')].map((th) => th.textContent.trim());
      const stats = [...ps.querySelectorAll('.bz-ps-stat[data-app]')];
      const pct = stats.map((s) => Number(s.querySelector('b')?.textContent.replace('%', '')));
      add('1. Thẻ % mỗi app', stats.length === apps.length && pct.every((n) => n >= 0 && n <= 100) ? 'PASS' : 'FAIL', '.bz-ps-stat[data-app]', `${stats.length} thẻ / ${apps.length} app · ${pct.join(', ')}%`);
      const trs = [...table.querySelectorAll('tbody tr[data-id]')];
      const cells = [...table.querySelectorAll('tbody .bz-ps-lv')];
      const offLv = cells.filter((c) => !/^[0-4]$/.test(c.dataset.lv ?? ''));
      add('2. Mức 0–4', trs.length && cells.length === trs.length * apps.length && !offLv.length ? 'PASS' : 'FAIL', 'tbody .bz-ps-lv[data-lv]', `${trs.length} mục × ${apps.length} app = ${cells.length} ô · lạ ${offLv.length}`);
      const noTitle = cells.filter((c) => !c.getAttribute('title'));
      add('3. Bằng chứng khi trỏ', noTitle.length ? 'FAIL' : 'PASS', '.bz-ps-lv[title]', noTitle.length ? `${noTitle.length} ô thiếu` : 'đủ');
      add('4. Chú giải 5 mức', ps.querySelectorAll('.bz-ps-legend .bz-ps-key').length === 5 ? 'PASS' : 'FAIL', '.bz-ps-legend .bz-ps-key', ps.querySelectorAll('.bz-ps-legend .bz-ps-key').length);
    }
  }
  console.table(rows);
  const fail = rows.filter((r) => r.status === 'FAIL').length, skip = rows.filter((r) => r.status === 'SKIP').length;
  console.log(`[claude-handoff] S003-13 · tinh-trang-nen-tang · surface=${location.pathname}${location.hash} · failed=${fail} · skipped=${skip}`);
})();
