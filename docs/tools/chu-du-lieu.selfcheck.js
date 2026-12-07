// [2026-12-02 08:15 PM Johnny Chu - Chu Hoàng Anh] S007-④ K6 — self-check trình duyệt màn Chủ dữ liệu — CHỈ ĐỌC.
//
// Dùng ở đâu: app có gắn core.authority.* (app mẫu: VI_DU_DEV=1 node examples/server.mjs ⇒ http://127.0.0.1:8130/#/chu-du-lieu).
//   Mở màn, đợi bảng tải xong, dán cả tệp vào Console. Không ghi, không đóng băng, không huỷ gì; chạy lại bao nhiêu lần cũng được.
// Kiểm gì: GET /api/v1/authority (công khai cho người có quyền đọc) · mỗi trục một dòng .bz-auth-table · loại dòng (chủ / đang chuyển / bản chiếu / bên khác)
//   khớp máy chủ · mã ghép 4 số KHÔNG nằm trong danh sách (chỉ đọc bằng /pairing) · không tràn ngang. Chỉ in mã trục, loại dòng, số đếm.
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const key = document.querySelector('meta[name="vi-du-key"]')?.content;
  const headers = key && !key.startsWith('__') ? { 'x-api-key': key } : {};
  const tier = innerWidth < 640 ? 'điện thoại' : innerWidth < 1024 ? 'máy tính bảng' : 'máy tính';

  const r = await fetch('/api/v1/authority', { credentials: 'same-origin', headers });
  const b = await r.json().catch(() => null); const d = b && 'data' in b ? b.data : b;
  add('1. Đọc chủ dữ liệu', r.ok ? 'PASS' : r.status === 403 ? 'SKIP' : 'FAIL', '/api/v1/authority',
    r.ok ? `bản cài này ${d.self ?? '— chưa đặt'} · ${d.items.length} dòng · ${d.axes.length} trục khai` : r.status === 404 ? 'app chưa gắn core.authority.list' : `HTTP ${r.status}`);
  if (r.ok) add('2. Danh sách không mang mã ghép', /"(pairingToken|pairing_token|token)"\s*:/.test(JSON.stringify(d)) ? 'FAIL' : 'PASS', '/api/v1/authority', 'mã 4 số chỉ đọc qua /pairing của bên mời');

  const grid = document.querySelector('.bz-auth-table');
  if (!grid) {
    let st = null; for (let i = 0; i < 20 && !(st = document.querySelector('.bz-auth-table')); i++) await sleep(250);
    if (!st) add('3. Bảng trục', document.querySelector('.bz-state, [role="alert"]') ? 'PASS' : 'SKIP', '.bz-auth-table', document.querySelector('.bz-state, [role="alert"]')?.textContent.trim().slice(0, 100) ?? 'không phải màn Chủ dữ liệu — mở #/chu-du-lieu');
  }
  const table = document.querySelector('.bz-auth-table');
  if (table && r.ok) {
    for (let i = 0; i < 20 && table.querySelector('tr[data-axis]:not([data-kind])'); i++) await sleep(250);
    const tr = [...table.querySelectorAll('tbody tr[data-axis]')];
    const axes = new Set([...d.items.map((x) => x.axis), ...d.axes.map((x) => x.axis)]);
    const thieu = [...axes].filter((a) => !tr.some((x) => x.dataset.axis === a));
    add('3. Mỗi trục một dòng', thieu.length ? 'FAIL' : 'PASS', '.bz-auth-table tr[data-axis]', `máy chủ ${axes.size} trục · trang ${tr.length} dòng${thieu.length ? ` · thiếu ${thieu.join(', ')}` : ''}`);
    const lech = d.items.filter((it) => {
      const row = tr.find((x) => x.dataset.axis === it.axis); if (!row) return false;
      const want = it.state === 'transferring' ? 'transferring' : it.state === 'replica' ? 'replica' : it.ownerInstance === d.self ? 'own' : 'other-owner';
      return row.dataset.kind !== want && row.dataset.kind !== 'error';
    });
    add('4. Loại dòng khớp máy chủ', lech.length ? 'FAIL' : 'PASS', 'tr[data-kind]', lech.length ? `lệch: ${lech.map((x) => x.axis).join(', ')}` : tr.map((x) => `${x.dataset.axis}=${x.dataset.kind}`).join(' · '));
    const khoa = [...table.querySelectorAll('.bz-locked')];
    add('5. Nút khoá kèm lý do', khoa.length === 0 ? 'SKIP' : khoa.every((x) => x.querySelector('small')?.textContent.trim()) ? 'PASS' : 'FAIL', '.bz-locked', `${khoa.length} nút khoá`);
  }
  const m = document.querySelector('main') ?? document.body;
  add('9. Không tràn ngang', m.scrollWidth <= m.clientWidth + 1 ? 'PASS' : 'FAIL', 'main', `${tier} · ${innerWidth}px`);

  console.log(`[chu-du-lieu.selfcheck] ${location.origin + location.pathname}${location.hash} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((x) => x.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-007 task=S007-④-chu-du-lieu surface=${location.hash || '/'} tier=${tier} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
