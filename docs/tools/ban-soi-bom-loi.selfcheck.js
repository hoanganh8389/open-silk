// [2026-12-02 02:35 PM Johnny Chu - Chu Hoàng Anh] S007-I-4 — self-check BƠM LỖI cho Bàn soi (CÓ GỌI ACTION — chế độ ghi, phải bật rõ).
//
// ⚠ Chỉ máy phát triển: app mẫu chạy với INSPECTOR=dev (VI_DU_DEV=1 INSPECTOR=dev node examples/server.mjs ⇒ http://127.0.0.1:8130/).
//   Ngoài chế độ dev, máy chủ KHÔNG gắn action bơm lỗi ⇒ mọi dòng SKIP.
// Bật: gõ  window.BZ_BOM_LOI = 'co'  rồi dán tệp này vào Console. Thiếu dòng đó ⇒ không gọi gì, chỉ in hướng dẫn.
// Làm gì: gọi 5 action vidu.soi.* (chỉ SELECT; "ghi thử" không ghi bảng nghiệp vụ — lõi ghi bằng chứng + khoá chống gửi trùng, tự hết hạn),
//   rồi đọc Bàn soi (GET /api/v1/system/inspect/traces…) xem đúng cờ: duplicate + n1 · slow · failed · new → replayed · authz denied.
//   Giá trị tham số mồi không được có trong trace / gói. Chạy lại được (mỗi lần một Idempotency-Key mới). Không in khoá, SQL, mã đơn vị.
(async () => {
  if (window.BZ_BOM_LOI !== 'co') { console.warn("[ban-soi-bom-loi] chế độ GHI: gõ window.BZ_BOM_LOI = 'co' rồi chạy lại (chỉ trên máy phát triển, INSPECTOR=dev)."); return; }
  const MOI = 'moi-soi-7351-khong-duoc-lo';
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const metaKey = (n) => { const m = document.querySelector(`meta[name="${n}"]`); return m && m.content && !m.content.startsWith('__') ? m.content : null; };
  const owner = metaKey('vi-du-key'); const viewer = metaKey('vi-du-key-xem');
  const req = async (method, path, { key = owner, idem } = {}) => {
    const h = { ...(key ? { 'x-api-key': key } : {}), ...(idem ? { 'idempotency-key': idem } : {}), ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) };
    try { const r = await fetch(path, { method, credentials: 'same-origin', headers: h, ...(method === 'POST' ? { body: '{}' } : {}) }); let b = null; try { b = await r.json(); } catch { /* */ } return { status: r.status, body: b }; }
    catch (e) { return { status: 0, body: null }; }
  };
  const data = (b) => (b && typeof b === 'object' && 'data' in b ? b.data : b);
  const T = '/api/v1/system/inspect/traces';
  const soi = async (id) => {
    const l = await req('GET', `${T}?limit=50`); const ts = (data(l.body) || {}).traces || [];
    const tr = ts.find((t) => JSON.stringify(t).includes(id)); if (!tr) return null;
    const ct = data((await req('GET', `${T}/${encodeURIComponent(tr.traceId)}`)).body) || {};
    const pk = data((await req('GET', `${T}/${encodeURIComponent(tr.traceId)}/pack`)).body);
    return { ct, leak: JSON.stringify(ct).includes(MOI) || JSON.stringify(pk).includes(MOI) };
  };
  const flags = (ct) => (ct.groups || []).flatMap((g) => g.flags || []);
  const act = (ct, id) => (ct.actions || []).find((a) => a.action === id) || {};
  const P = (p) => `/api/v1/vi-du/soi/${p}`;

  const probe = await req('POST', P('cham'));
  if (probe.status === 404) {
    add('0. Có action bơm lỗi', 'SKIP', P('*'), 'máy chủ không gắn vidu.soi.* (cần INSPECTOR=dev trên app mẫu)');
  } else {
    add('0. Có action bơm lỗi', probe.status === 200 ? 'PASS' : 'FAIL', P('cham'), `HTTP ${probe.status}`);
    const c1 = await soi('vidu.soi.cham');
    add('1. Câu chậm ⇒ slow', c1 && flags(c1.ct).includes('slow') && !c1.leak ? 'PASS' : 'FAIL', P('cham'), c1 ? `cờ ${flags(c1.ct).join(',') || '—'}${c1.leak ? ' · LỘ giá trị mồi' : ''}` : 'không thấy trace');

    await req('POST', P('cau-trung'));
    const c2 = await soi('vidu.soi.cau-trung'); const f2 = c2 ? flags(c2.ct) : [];
    add('2. Câu trùng ⇒ duplicate + n1', c2 && f2.includes('duplicate') && f2.includes('n1') && !c2.leak ? 'PASS' : 'FAIL', P('cau-trung'), c2 ? `cờ ${f2.join(',') || '—'}${c2.leak ? ' · LỘ giá trị mồi' : ''}` : 'không thấy trace');

    const r3 = await req('POST', P('loi-sql'));
    const c3 = await soi('vidu.soi.loi-sql');
    add('3. Câu hỏng ⇒ failed, action lỗi', c3 && r3.status >= 400 && flags(c3.ct).includes('failed') && !c3.leak ? 'PASS' : 'FAIL', P('loi-sql'), c3 ? `HTTP ${r3.status} · cờ ${flags(c3.ct).join(',') || '—'}` : 'không thấy trace');

    const k = `bom-loi-${Date.now().toString(36)}`;
    await req('POST', P('ghi-thu'), { idem: k }); const a1 = (await soi('vidu.soi.ghi-thu')) || { ct: {} };
    await req('POST', P('ghi-thu'), { idem: k }); const a2 = (await soi('vidu.soi.ghi-thu')) || { ct: {} };
    const i1 = act(a1.ct, 'vidu.soi.ghi-thu').idempotency, i2 = act(a2.ct, 'vidu.soi.ghi-thu').idempotency;
    add('4. Gửi trùng ⇒ new → replayed', i1 === 'new' && i2 === 'replayed' ? 'PASS' : 'FAIL', P('ghi-thu'), `${i1 || '—'} → ${i2 || '—'}`);

    if (!viewer) add('5. Từ chối quyền ⇒ denied', 'SKIP', P('ghi-thu'), 'trang không có khoá chỉ xem (meta vi-du-key-xem)');
    else {
      const r5 = await req('POST', P('ghi-thu'), { key: viewer, idem: `${k}-cam` });
      const c5 = await soi('vidu.soi.ghi-thu'); const b5 = c5 ? act(c5.ct, 'vidu.soi.ghi-thu') : {};
      add('5. Từ chối quyền ⇒ denied', r5.status === 403 && b5.authz === 'denied' && b5.code === 'FORBIDDEN' ? 'PASS' : 'FAIL', P('ghi-thu'), `HTTP ${r5.status} · ${b5.authz || '—'} ${b5.code || ''}`);
      const r6 = await req('GET', `${T}?limit=5`, { key: viewer });
      add('6. Người xem không đọc được Bàn soi', r6.status === 403 ? 'PASS' : 'FAIL', T, `HTTP ${r6.status}`);
    }
  }
  add('7. Epoch cũ', 'SKIP', '—', 'khối sổ nhận / epoch trên Bàn soi chưa có (S006-I4-3, chờ lane T)');

  console.log(`[ban-soi-bom-loi.selfcheck] ${location.origin + location.pathname} · ${new Date().toISOString()} · chế độ GHI`);
  console.table(rows);
  const n = (s) => rows.filter((r) => r.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-006 task=S007-I-4 surface=${location.pathname} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
