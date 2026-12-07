// [2026-12-02 08:15 PM Johnny Chu - Chu Hoàng Anh] S007-④ K6 — self-check trình duyệt màn Kết nối (k1 · k3 · k4 · k5) — CHỈ ĐỌC.
//
// Dùng ở đâu: app có gắn core.sync.* (app mẫu: VI_DU_DEV=1 node examples/server.mjs ⇒ http://127.0.0.1:8130/#/ket-noi). Mở MỘT trong bốn màn, đợi tải xong, dán cả tệp vào Console:
//   #/ket-noi (k1) · #/ket-noi/cai-dat/<bản cài> (k3) · #/ket-noi/hop-thu?folder=… (k4) · #/ket-noi/goi/<in|out>/<mã gói> (k5).
//   App khác dùng đường dẫn khác: đặt window.BZ_KN_VIEW = 'k1' | 'k3' | 'k4' | 'k5' trước khi dán. Không ghi gì; chạy lại bao nhiêu lần cũng được.
// Kiểm gì: GET /api/v1/sync/peers · /api/v1/sync/mailbox · /api/v1/sync/mailbox/:dir/:ref (cần sync:manage) · DOM khớp số máy chủ trả ·
//   không có trường bí mật trong phản hồi lẫn trang · nút chưa có lõi khoá KÈM lý do · k3 không có nút Lưu (chủ chốt Q-K-3) · URL giữ thư mục / ứng dụng (R-ROUTE) · không tràn ngang.
//   Không in dữ liệu nghiệp vụ: chỉ số đếm, trạng thái, mã bản cài.
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const key = document.querySelector('meta[name="vi-du-key"]')?.content;
  const headers = key && !key.startsWith('__') ? { 'x-api-key': key } : {};
  const get = async (url) => { const r = await fetch(url, { credentials: 'same-origin', headers }); const b = await r.json().catch(() => null); return { status: r.status, ok: r.ok, data: b && 'data' in b ? b.data : b }; };
  const BI_MAT = /"(secret|password|token|privateKey|private_key)"\s*:/i;

  const raw = location.hash.replace(/^#\/?/, ''); const at = raw.indexOf('?');
  const parts = (at < 0 ? raw : raw.slice(0, at)).split('/').filter(Boolean).map(decodeURIComponent);
  const qs = new URLSearchParams(at < 0 ? '' : raw.slice(at + 1));
  const view = window.BZ_KN_VIEW ?? (parts[0] !== 'ket-noi' ? null : parts[1] === 'cai-dat' ? 'k3' : parts[1] === 'hop-thu' ? 'k4' : parts[1] === 'goi' ? 'k5' : 'k1');
  const tier = innerWidth < 640 ? 'điện thoại' : innerWidth < 1024 ? 'máy tính bảng' : 'máy tính';
  const doneLoading = async (sel) => { for (let i = 0; i < 24; i++) { if (document.querySelector(sel) && !document.querySelector('.bz-state.bz-loading, [data-kind="loading"]')) return true; await sleep(250); } return !!document.querySelector(sel); };

  const peers = await get('/api/v1/sync/peers');
  add('1. Đọc danh sách kết nối', peers.ok ? 'PASS' : peers.status === 403 ? 'SKIP' : 'FAIL', '/api/v1/sync/peers',
    peers.ok ? `${peers.data.peers.length} bản cài` : peers.status === 403 ? 'thiếu quyền sync:manage — màn phải hiện "không có quyền"' : peers.status === 404 ? 'app chưa gắn core.sync.peers.list' : `HTTP ${peers.status}`);
  if (peers.ok) add('2. Phản hồi không có bí mật', BI_MAT.test(JSON.stringify(peers.data)) ? 'FAIL' : 'PASS', '/api/v1/sync/peers', 'không có trường secret / password / token');

  if (!view) add('3. Giao diện', 'SKIP', location.hash || '/', 'không phải màn Kết nối — mở #/ket-noi hoặc đặt window.BZ_KN_VIEW');
  else if (view === 'k1') {
    await doneLoading('.bz-peers');
    const tr = [...document.querySelectorAll('.bz-peer-table tbody tr[data-peer]')];
    const want = peers.ok ? peers.data.peers.length : null;
    add('3. k1: mỗi bản cài một dòng', want === null ? 'SKIP' : tr.length === want ? 'PASS' : want === 0 && document.querySelector('.bz-peers [data-kind="empty"], .bz-peers .bz-state') ? 'PASS' : 'FAIL', '.bz-peer-table tr[data-peer]', `máy chủ ${want} · trang ${tr.length} · trạng thái: ${[...new Set(tr.map((r) => r.dataset.status))].join(', ')}`);
    const khoa = [...document.querySelectorAll('.bz-peers .bz-locked')];
    const thieuLyDo = khoa.filter((x) => !x.querySelector('small')?.textContent.trim());
    add('4. Nút chưa có lõi khoá kèm lý do', khoa.length === 0 ? 'SKIP' : thieuLyDo.length ? 'FAIL' : 'PASS', '.bz-locked', `${khoa.length} nút khoá · ${thieuLyDo.length} thiếu lý do`);
    // [2026-12-02 11:44 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 Đối soát — ô số "Đối soát gần nhất" khớp core.sync.reconcile.list (đếm trục đã chạy / khớp)
    const rc = await get('/api/v1/sync/reconcile');
    const o = document.querySelector('[data-kpi="doi-soat"] b')?.textContent.trim();
    if (!rc.ok) add('5. Ô "Đối soát gần nhất" khớp máy chủ', rc.status === 403 || rc.status === 404 ? 'SKIP' : 'FAIL', '/api/v1/sync/reconcile', rc.status === 404 ? 'app chưa gắn core.sync.reconcile.*' : `HTTP ${rc.status}`);
    else {
      const items = rc.data.items ?? []; const ran = items.filter((i) => i.last); const match = ran.filter((i) => i.last.status === 'match').length;
      const want = items.length === 0 ? null : ran.length ? `khớp ${match} / ${ran.length}` : 'chưa';
      add('5. Ô "Đối soát gần nhất" khớp máy chủ', want === null ? (o ? 'FAIL' : 'SKIP') : o === want ? 'PASS' : 'FAIL', '/api/v1/sync/reconcile', want === null ? 'không có trục khai nguồn đối soát' : `máy chủ "${want}" · trang "${o ?? '— không có ô'}"`);
    }
  } else if (view === 'k3') {
    await doneLoading('.bz-peer-set');
    const set = document.querySelector('.bz-peer-set');
    if (!set) add('3. k3: thông số kết nối', 'FAIL', '.bz-peer-set', 'không thấy khối thông số');
    else {
      const luu = [...document.querySelectorAll('.bz-peers button')].some((b) => b.textContent.trim() === 'Lưu');
      add('3. k3: chỉ đọc, không có nút Lưu (Q-K-3)', luu ? 'FAIL' : 'PASS', '.bz-peers button', luu ? 'còn nút Lưu' : 'không có nút Lưu, không có ô nhập');
      const oNhap = set.querySelectorAll('input, select, textarea').length;
      add('4. k3: không có ô sửa', oNhap ? 'FAIL' : 'PASS', '.bz-peer-set input', `${oNhap} ô nhập`);
    }
  } else if (view === 'k4') {
    await doneLoading('.bz-mail, .bz-mailbox, table');
    const folder = qs.get('folder') ?? 'inbox'; const peer = qs.get('peer');
    const r = await get(`/api/v1/sync/mailbox?folder=${encodeURIComponent(folder)}${peer ? `&peer=${encodeURIComponent(peer)}` : ''}`);
    const domRows = document.querySelectorAll('main table tbody tr').length;
    add('3. k4: số gói khớp máy chủ (thư mục + ứng dụng trên URL)', !r.ok ? (r.status === 403 ? 'SKIP' : 'FAIL') : (domRows === r.data.rows.length || (r.data.rows.length === 0 && domRows === 0)) ? 'PASS' : 'FAIL',
      '/api/v1/sync/mailbox', r.ok ? `thư mục ${folder}${peer ? ` · ${peer}` : ''} · máy chủ ${r.data.rows.length} · trang ${domRows}` : `HTTP ${r.status}`);
    if (r.ok) add('4. Phản hồi không có bí mật', BI_MAT.test(JSON.stringify(r.data)) ? 'FAIL' : 'PASS', '/api/v1/sync/mailbox', '');
  } else if (view === 'k5') {
    const [, , dir, ref] = parts;
    const r = dir && ref ? await get(`/api/v1/sync/mailbox/${encodeURIComponent(dir)}/${encodeURIComponent(ref)}`) : { ok: false, status: 0 };
    add('3. k5: đọc gói', r.ok ? 'PASS' : r.status === 404 ? 'FAIL' : 'SKIP', '/api/v1/sync/mailbox/:dir/:ref', r.ok ? `chiều ${dir}` : `HTTP ${r.status}`);
    if (r.ok) add('4. Phản hồi không có bí mật', BI_MAT.test(JSON.stringify(r.data)) ? 'FAIL' : 'PASS', '/api/v1/sync/mailbox/:dir/:ref', 'nội dung gói đã che ở máy chủ');
    await doneLoading('main pre, main code');
    const sua = [...document.querySelectorAll('main textarea, main [contenteditable="true"]')].length;
    add('5. k5: nội dung chỉ đọc', sua ? 'FAIL' : 'PASS', 'main textarea', `${sua} ô sửa nội dung`);
  }
  // [2026-12-03 08:17 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-133 — lớp tiện ích .bz-mono / .bz-sp chỉ có kiểu TRONG phạm vi màn (k1 .bz-peers · k4 .bz-mail · k5 .bz-mail-pkg · c3 .bz-auth): đo kiểu thật, phần tử ngoài phạm vi ⇒ mất kiểu
  if (view) {
    const tien = [...document.querySelectorAll('.bz-mono, .bz-sp')];
    const hong = tien.filter((e) => (e.classList.contains('bz-mono') ? !/mono/i.test(getComputedStyle(e).fontFamily) : getComputedStyle(e).flexGrow !== '1'));
    add('8. Lớp tiện ích có kiểu (.bz-mono đơn cách · .bz-sp giãn)', !tien.length ? 'SKIP' : hong.length ? 'FAIL' : 'PASS', '.bz-mono, .bz-sp', `${tien.length} phần tử · mất kiểu ${hong.length}${hong.length ? ` (gốc: ${hong[0].closest('[class^="bz-"]')?.className.split(' ')[0] ?? '—'})` : ''}`);
  }
  if (view) { const m = document.querySelector('main') ?? document.body; add('9. Không tràn ngang', m.scrollWidth <= m.clientWidth + 1 ? 'PASS' : 'FAIL', 'main', `${tier} · ${innerWidth}px`); }

  console.log(`[ket-noi.selfcheck] ${location.origin + location.pathname}#/${parts.slice(0, 2).join('/')} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((r) => r.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-007 task=S007-④-ket-noi surface=${view ?? 'none'} tier=${tier} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
