// [2026-12-02 07:47 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — self-check trình duyệt "Thông tin thêm" (trường mở rộng của app khác, mockup e1…e4) — CHỈ ĐỌC.
//
// Dùng ở đâu: màn có khai `app` (app mẫu: VI_DU_DEV=1 node examples/server.mjs ⇒ http://127.0.0.1:8130/#/vidu.tai-san-kt/list).
//   Mở MỘT bản ghi ở màn chi tiết (#/vidu.tai-san-kt/detail/<id>) hoặc màn sửa (#/vidu.tai-san-kt/form/<id>), đợi tải xong, dán cả tệp vào Console.
//   Không ghi, không lưu gì; chạy lại bao nhiêu lần cũng được. Không in giá trị trường — chỉ số đếm, trạng thái, nhãn nguồn.
// Kiểm gì: GET /api/v1/meta/screens (form.extension) · GET /api/v1/<app>/<thực-thể>/<id>/ext (đọc phần mở rộng) ·
//   chi tiết: khối .bz-ext-sec (bốn trạng thái), nhãn nguồn khớp bậc máy chủ trả (Q-E-2), trường bị che hiện "đã che" ·
//   màn sửa: nhóm .bz-ext sau trường chính, ô bị che khoá, đúng MỘT nút Lưu (Q-E-1) · không tràn ngang ở bề rộng hiện tại.
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const key = document.querySelector('meta[name="vi-du-key"]')?.content; // chỉ app mẫu; app thật dùng phiên (cookie)
  const headers = key && !key.startsWith('__') ? { 'x-api-key': key } : {};
  const get = async (url) => { const r = await fetch(url, { credentials: 'same-origin', headers }); const b = await r.json().catch(() => null); return { status: r.status, ok: r.ok, data: b && 'data' in b ? b.data : b }; };

  const raw = location.hash.replace(/^#\/?/, ''); const at = raw.indexOf('?');
  const [screen = '', view = 'list', id] = (at < 0 ? raw : raw.slice(0, at)).split('/').map(decodeURIComponent);
  const tier = innerWidth < 640 ? 'điện thoại' : innerWidth < 1024 ? 'máy tính bảng' : 'máy tính';

  let ext = null; let entity = null;
  if (!screen) add('1. Màn có phần mở rộng', 'SKIP', '/api/v1/meta/screens', 'URL không có màn — mở #/<màn>/detail/<id>');
  else {
    const r = await get(`/api/v1/meta/screens?key=${encodeURIComponent(screen)}`);
    const m = r.ok ? (r.data?.screens ?? [])[0] : null; ext = m?.form?.extension ?? null; entity = m?.entity ?? null;
    add('1. Màn có phần mở rộng', !r.ok ? 'FAIL' : ext?.fields?.length ? 'PASS' : 'SKIP', `/api/v1/meta/screens?key=${screen}`,
      !r.ok ? `HTTP ${r.status}` : ext ? `app ${ext.app} · ${ext.fields.length} trường` : 'màn không khai app ⇒ không có "Thông tin thêm"');
  }

  let vals = null;
  if (!ext || !id) add('2. Đọc phần mở rộng của bản ghi', 'SKIP', '…/ext', ext ? 'mở một bản ghi (detail / form) rồi chạy lại' : 'không có phần mở rộng');
  else {
    const path = `/api/v1/${ext.app}/${entity.split('.').slice(1).join('.')}/${encodeURIComponent(id)}/ext`;
    const r = await get(path);
    vals = r.ok ? (r.data?.values ?? null) : null;
    const src = vals ? Object.values(vals).map((x) => x?.source ?? 'chưa có') : [];
    add('2. Đọc phần mở rộng của bản ghi', r.ok && vals ? 'PASS' : r.status === 403 ? 'SKIP' : 'FAIL', path.replace(/\/[^/]+\/ext$/, '/:id/ext'),
      r.ok ? `${src.length} trường · nguồn: ${[...new Set(src)].join(', ')}` : r.status === 403 ? 'không có quyền đọc (giao diện phải hiện trạng thái "không có quyền")' : `HTTP ${r.status}`);
  }

  const LABEL = { tenant: 'mặc định đơn vị', org: 'theo tổ chức', branch: 'theo chi nhánh' };
  if (view === 'detail' && ext) {
    let sec = null;
    for (let i = 0; i < 20; i++) { sec = document.querySelector('.bz-ext-sec'); if (sec && sec.dataset.state !== 'loading') break; await sleep(250); }
    if (!sec) add('3. Khối "Thông tin thêm" trên chi tiết', 'FAIL', '.bz-ext-sec', 'không thấy khối — màn có extension mà chi tiết không vẽ');
    else {
      const st = sec.dataset.state;
      add('3. Khối "Thông tin thêm" trên chi tiết', st === 'loading' ? 'FAIL' : st === 'error' ? (/Cách sửa/.test(sec.textContent) ? 'PASS' : 'FAIL') : 'PASS', '.bz-ext-sec', `trạng thái ${st}`);
      if (vals && st === 'ready') {
        const want = Object.entries(vals).filter(([, x]) => typeof x?.value === 'string' && x.value.includes('•') ? true : LABEL[x?.source]).length;
        const got = sec.querySelectorAll('.bz-src').length;
        const masked = Object.values(vals).filter((x) => typeof x?.value === 'string' && x.value.includes('•')).length;
        add('4. Nhãn nguồn theo bậc (Q-E-2)', got === want ? 'PASS' : 'FAIL', '.bz-src', `máy chủ ${want} trường có bậc / che · giao diện ${got} nhãn`);
        const daChe = [...sec.querySelectorAll('.bz-src')].filter((s) => s.textContent.trim() === 'đã che').length;
        add('5. Trường nhạy cảm hiện "đã che"', masked === 0 ? 'SKIP' : daChe === masked ? 'PASS' : 'FAIL', '.bz-src', masked ? `${masked} trường bị che · ${daChe} nhãn "đã che"` : 'khoá này thấy nguyên giá trị (có quyền ghi)');
      } else add('4. Nhãn nguồn theo bậc (Q-E-2)', 'SKIP', '.bz-src', `khối ở trạng thái ${st}`);
      add('7. Không tràn ngang', sec.scrollWidth <= sec.clientWidth + 1 ? 'PASS' : 'FAIL', '.bz-ext-sec', `${tier} · ${innerWidth}px`);
    }
  } else if (view === 'form' && ext) {
    let grp = null;
    for (let i = 0; i < 20 && !(grp = document.querySelector('.bz-ext')); i++) await sleep(250);
    if (!grp) add('3. Nhóm "Thông tin thêm" trong màn sửa', 'FAIL', '.bz-ext', 'không thấy nhóm');
    else {
      const sheet = grp.closest('form, .bz-sheet') ?? document;
      const after = [...sheet.querySelectorAll('input, select, textarea')].findIndex((x) => grp.contains(x)) > 0;
      add('3. Nhóm "Thông tin thêm" trong màn sửa', after ? 'PASS' : 'FAIL', '.bz-ext', after ? `sau trường chính · ${grp.querySelectorAll('input, select, textarea').length} ô` : 'nhóm đứng trước trường chính');
      const masked = vals ? Object.entries(vals).filter(([, x]) => typeof x?.value === 'string' && x.value.includes('•')).map(([k]) => k) : [];
      const locked = masked.filter((k) => document.getElementById(`bz-f-${k}`)?.readOnly).length;
      add('5. Ô bị che bị khoá', masked.length === 0 ? 'SKIP' : locked === masked.length ? 'PASS' : 'FAIL', 'input[readonly]', masked.length ? `${masked.length} ô bị che · ${locked} khoá` : 'không có ô bị che');
      const saves = [...sheet.querySelectorAll('.bz-primary')].filter((b) => !b.closest('.bz-ext-sheet')).length;
      add('6. Một nút Lưu (Q-E-1)', saves === 1 ? 'PASS' : 'FAIL', '.bz-sheet .bz-primary', `${saves} nút chính trong sheet (phần chính + Thông tin thêm lưu chung)`);
      add('7. Không tràn ngang', grp.scrollWidth <= grp.clientWidth + 1 ? 'PASS' : 'FAIL', '.bz-ext', `${tier} · ${innerWidth}px`);
    }
  } else add('3. Giao diện', 'SKIP', `#/${screen}/${view}`, 'mở màn chi tiết hoặc màn sửa của một bản ghi');

  console.log(`[thong-tin-them.selfcheck] ${location.origin + location.pathname}#/${screen}/${view}/:id · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((r) => r.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-007 task=S007-V2-5 surface=#/${screen}/${view} tier=${tier} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
