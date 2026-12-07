// [2026-12-02 02:18 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 / S007-I-4 — self-check trình duyệt của Bàn soi (CHỈ ĐỌC).
//
// Dùng ở đâu: trang của một app Open Silk có gắn Bàn soi (vd app mẫu: VI_DU_DEV=1 INSPECTOR=dev node examples/server.mjs ⇒ http://127.0.0.1:8130/).
//   Không cần tham số URL. Đăng nhập bằng người có quyền devtools:read (chủ đơn vị / nhà phát triển), bấm vài màn để có lượt, rồi dán toàn bộ tệp vào Console.
// Kiểm gì: GET /api/v1/system/inspect/traces · /traces/:id · /traces/:id/pack (cùng trang, credentials same-origin; khoá dùng thử của app mẫu lấy từ
//   <meta name="vi-du-key"> nếu có — không in ra). Thanh `.bz-ins` có trên trang. Không ghi gì, không lưu gì, chạy lại bao nhiêu lần cũng được.
// Không in: khoá, câu SQL, mã đơn vị, nội dung trace. Chỉ in trạng thái + số đếm + mã lỗi. Điều kiện chưa có ⇒ SKIP (không bao giờ đổi thành PASS).
(async () => {
  const SURFACE = location.origin + location.pathname;
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const meta = document.querySelector('meta[name="vi-du-key"]');
  const headers = meta && meta.content && !meta.content.startsWith('__') ? { 'x-api-key': meta.content } : {};
  const get = async (path) => {
    try {
      const r = await fetch(path, { credentials: 'same-origin', headers });
      let body = null; try { body = await r.json(); } catch { /* không phải JSON */ }
      return { status: r.status, body };
    } catch (e) { return { status: 0, body: null, err: e && e.name }; }
  };
  const data = (b) => (b && typeof b === 'object' && 'data' in b ? b.data : b);
  const code = (b) => (b && (b.code || (b.error && b.error.code))) || '';

  const T = '/api/v1/system/inspect/traces';
  const l = await get(`${T}?limit=20`);
  if (l.status === 404) add('1. App có gắn Bàn soi', 'SKIP', T, 'không có tuyến: app chưa gắn INSPECTOR_ACTIONS hoặc Bàn soi tắt (INSPECTOR rỗng / off)');
  else if (l.status === 401 || l.status === 403) add('1. App có gắn Bàn soi', 'FAIL', T, `HTTP ${l.status} ${code(l.body)} — cần đăng nhập người có quyền devtools:read`);
  else if (l.status !== 200) add('1. App có gắn Bàn soi', 'FAIL', T, `HTTP ${l.status} ${code(l.body)}`);
  else add('1. App có gắn Bàn soi', 'PASS', T, 'HTTP 200');

  const d = l.status === 200 ? data(l.body) || {} : null;
  if (!d) add('2. Bàn soi đang bật', 'SKIP', T, 'bước 1 chưa đạt');
  else if (d.enabled === false) add('2. Bàn soi đang bật', 'SKIP', T, 'enabled=false (INSPECTOR rỗng / off)');
  else add('2. Bàn soi đang bật', 'PASS', T, `chế độ ${d.mode || '?'}`);

  if (!d || d.enabled === false) add('3. Đơn vị được che', 'SKIP', T, 'chưa có dữ liệu');
  else add('3. Đơn vị được che', d.env && /^t-•••/.test(d.env.tenant || '') ? 'PASS' : 'FAIL', T, d.env ? 'env.tenant dạng t-•••xx' : 'thiếu env');

  const traces = d && Array.isArray(d.traces) ? d.traces : [];
  const leakInList = traces.some((t) => JSON.stringify(t).includes('core.inspect.'));
  if (!d || d.enabled === false) add('4. Có lượt để soi', 'SKIP', T, 'chưa có dữ liệu');
  else if (traces.length === 0) add('4. Có lượt để soi', 'SKIP', T, 'chưa có lượt nào — bấm vài màn rồi chạy lại');
  else add('4. Có lượt để soi', leakInList ? 'FAIL' : 'PASS', T, `${traces.length} lượt${leakInList ? ' · có lượt của chính core.inspect.* (không được hiện)' : ''}`);

  const first = traces[0];
  if (!first) { add('5. Câu SQL đã chuẩn hoá (không giá trị)', 'SKIP', `${T}/:traceId`, 'không có lượt'); add('6. Gói truy vết sạch', 'SKIP', `${T}/:traceId/pack`, 'không có lượt'); }
  else {
    const id = encodeURIComponent(first.traceId);
    const c = await get(`${T}/${id}`);
    const det = c.status === 200 ? data(c.body) || {} : null;
    if (!det) add('5. Câu SQL đã chuẩn hoá (không giá trị)', 'FAIL', `${T}/:traceId`, `HTTP ${c.status} ${code(c.body)}`);
    else {
      const texts = (det.sql || []).map((s) => s.text || '').filter(Boolean);
      const lit = texts.filter((s) => /'[^']+'/.test(s) || /\b\d{6,}\b/.test(s)).length; // chuỗi trong nháy đơn hoặc số dài ⇒ giá trị lọt
      if (texts.length === 0) add('5. Câu SQL đã chuẩn hoá (không giá trị)', 'SKIP', `${T}/:traceId`, 'lượt này không có câu SQL (chế độ sampled không giữ câu)');
      else add('5. Câu SQL đã chuẩn hoá (không giá trị)', lit ? 'FAIL' : 'PASS', `${T}/:traceId`, `${texts.length} câu · ${lit} câu còn giá trị`);
    }
    const p = await get(`${T}/${id}/pack`);
    if (p.status !== 200) add('6. Gói truy vết sạch', p.status === 404 ? 'SKIP' : 'FAIL', `${T}/:traceId/pack`, `HTTP ${p.status} ${code(p.body)}`);
    else {
      const raw = JSON.stringify(data(p.body));
      const bad = [/[\w.+-]+@[\w-]+\.[\w.]+/, /\b0\d{9,10}\b/, /\b(sk|pk|tok|key)_[A-Za-z0-9]{16,}/, /[A-Za-z]:\\|\/home\/|\/Users\//].filter((re) => re.test(raw)).length;
      add('6. Gói truy vết sạch', bad ? 'FAIL' : 'PASS', `${T}/:traceId/pack`, `${Math.round(raw.length / 1024)} KB · ${bad} loại dữ liệu cấm`);
    }
  }

  const bar = document.querySelector('.bz-ins');
  if (!d || d.enabled === false) add('7. Thanh Bàn soi trên trang', 'SKIP', '.bz-ins', 'Bàn soi tắt ⇒ thanh không vẽ là đúng');
  else if (!bar) add('7. Thanh Bàn soi trên trang', 'FAIL', '.bz-ins', 'không thấy — app chưa đặt <Slot name="shell:footer:before"> hoặc chưa registerInspectorBar()');
  else {
    // lỗi đã gặp trên trình duyệt thật: .bz-slot là display:contents ⇒ thanh thành ô lưới của app, bị ép vào cột menu (220 px)
    const w = Math.round(bar.getBoundingClientRect().width), vw = document.documentElement.clientWidth;
    add('7. Thanh Bàn soi trên trang', w >= vw * 0.6 ? 'PASS' : 'FAIL', '.bz-ins', w >= vw * 0.6 ? `rộng ${w} / ${vw} px` : `bị ép còn ${w} / ${vw} px — app cho khối trong khe nằm suốt bề ngang (vd .khung > .bz-slot > * { grid-column: 1 / -1 })`);
  }

  const prodLike = !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if (!d || d.enabled === false) add('8. Chế độ hợp nơi chạy', 'SKIP', T, 'Bàn soi tắt');
  else if (d.mode === 'dev' && prodLike) add('8. Chế độ hợp nơi chạy', 'FAIL', T, 'INSPECTOR=dev trên máy không phải máy phát triển — dùng sampled hoặc tắt');
  else add('8. Chế độ hợp nơi chạy', 'PASS', T, `${d.mode} trên ${prodLike ? 'máy chủ' : 'máy phát triển'}`);

  console.log(`[ban-soi.selfcheck] ${SURFACE} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((r) => r.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-006 task=S006-I5-3 surface=${location.pathname} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
