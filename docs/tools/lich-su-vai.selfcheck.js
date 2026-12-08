// [2026-12-08 07:44 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6a — self-check trình duyệt màn "Lịch sử vai" (mockup u6) — CHỈ ĐỌC.
//
// Dùng ở đâu: app có gắn ROLE_ACTIONS của lõi và vẽ <RoleHistoryScreen>. Đăng nhập bằng người có users:write, mở màn Lịch sử vai (có thể kèm ?from=…&to=…&user=…&role=…&kind=…),
//   đợi tải xong (CHƯA bấm "Tải thêm"), dán cả tệp vào Console. Không ghi gì, không bấm nút; chạy lại bao nhiêu lần cũng được. Chỉ in số đếm, mã dòng và loại việc (không tên người, không lý do).
// Kiểm gì: GET /api/v1/roles/history với đúng bộ lọc của URL · màn đã dựng (.bz-rhist-screen) · ô lọc khớp URL · các dòng đầu trên màn = trang đầu của máy chủ, đúng thứ tự
//   · việc bắt buộc có lý do (gán / thu hồi / gỡ luật) hiện lý do · biên nhận trên màn = máy chủ · không có nút sửa / xoá dòng · không tràn ngang.
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const key = document.querySelector('meta[name="vi-du-key"]')?.content;
  const token = sessionStorage.getItem('bizcity.accessToken');
  const headers = token ? { authorization: `Bearer ${token}` } : key && !key.startsWith('__') ? { 'x-api-key': key } : {};
  const tier = innerWidth < 640 ? 'điện thoại' : innerWidth < 1024 ? 'máy tính bảng' : 'máy tính';
  const qs = new URLSearchParams((location.hash.split('?')[1] ?? location.search.slice(1)));
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : '');
  const vnStart = (iso, plus = 0) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + plus) - 7 * 3600e3).toISOString().replace('.000Z', 'Z'); };
  const p = new URLSearchParams({ limit: '50' });
  if (day(qs.get('from'))) p.set('from', vnStart(qs.get('from')));
  if (day(qs.get('to'))) p.set('to', vnStart(qs.get('to'), 1));
  if (/^\d{1,18}$/.test(qs.get('user') ?? '')) p.set('userId', qs.get('user'));
  for (const k of ['role', 'kind']) if (qs.get(k)) p.set(k, qs.get(k));
  const unwrap = (b) => (b && 'meta' in b ? b : b?.data && 'meta' in b.data ? b.data : b);

  const r = await fetch(`/api/v1/roles/history?${p}`, { credentials: 'same-origin', headers });
  const body = unwrap(await r.json().catch(() => null));
  const page = Array.isArray(body?.data) ? body.data : null;
  add('1. Đọc lịch sử vai', r.ok && page ? 'PASS' : r.status === 401 || r.status === 403 ? 'SKIP' : 'FAIL', '/api/v1/roles/history',
    r.ok ? `${page?.length ?? '?'} dòng trang đầu${body?.meta?.nextCursor ? ' · còn trang sau' : ''}` : r.status === 403 ? 'thiếu users:write' : r.status === 404 ? 'app chưa gắn ROLE_ACTIONS' : `HTTP ${r.status}`);

  let root = null; for (let i = 0; i < 24 && !(root = document.querySelector('.bz-rhist-screen')); i++) await sleep(250);
  if (!root) add('2. Màn Lịch sử vai', 'SKIP', '.bz-rhist-screen', 'không phải màn Lịch sử vai — mở màn rồi chạy lại');
  else {
    for (let i = 0; i < 24 && root.querySelector('.bz-state[aria-busy="true"]'); i++) await sleep(250);
    const sel = (k) => root.querySelector(`select[data-filter="${k}"]`)?.value ?? '';
    const want = { user: qs.get('user') ?? '', role: qs.get('role') ?? '', kind: qs.get('kind') ?? '' };
    const bad = Object.keys(want).filter((k) => sel(k) !== want[k]);
    add('2. Ô lọc khớp URL', bad.length ? 'FAIL' : 'PASS', 'select[data-filter]', bad.length ? `lệch: ${bad.join(', ')}` : 'người · vai · loại việc khớp');
    const trs = [...root.querySelectorAll('tbody tr[data-id]')];
    if (!page) add('3. Dòng trên màn = máy chủ', 'SKIP', 'tr[data-id]', 'không đọc được máy chủ');
    else {
      const head = trs.slice(0, page.length).map((tr) => tr.dataset.id);
      const same = head.length === page.length && head.every((id, i) => id === page[i].id);
      add('3. Dòng trên màn = máy chủ', same ? 'PASS' : 'FAIL', 'tr[data-id]', `màn ${trs.length} · máy chủ ${page.length}${same ? '' : ' · lệch thứ tự / mã'}`);
      const need = page.filter((x) => ['assigned', 'revoked', 'rule_removed'].includes(x.kind));
      const noReason = need.filter((x) => { const tr = root.querySelector(`tr[data-id="${CSS.escape(x.id)}"]`); return !tr || tr.children[5]?.textContent?.trim() === '—'; });
      add('4. Việc bắt buộc có lý do', !need.length ? 'SKIP' : noReason.length ? 'FAIL' : 'PASS', 'td (Lý do)', `${need.length} dòng gán / thu hồi / gỡ luật · ${noReason.length} thiếu`);
      const rc = page.filter((x) => x.receipt);
      const wrongRc = rc.filter((x) => root.querySelector(`tr[data-id="${CSS.escape(x.id)}"] code`)?.title !== x.receipt);
      add('5. Biên nhận = máy chủ', !rc.length ? 'SKIP' : wrongRc.length ? 'FAIL' : 'PASS', 'td code[title]', `${rc.length} biên nhận · ${wrongRc.length} lệch`);
    }
    const edit = root.querySelectorAll('[data-act="edit"],[data-act="delete"]').length;
    add('6. Không sửa / xoá dòng', edit ? 'FAIL' : 'PASS', '[data-act]', `${edit} nút sửa / xoá`);
    // [2026-12-08 08:10 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6b — nút "⬇ Xuất CSV": có dòng ⇒ bấm được, không dòng ⇒ khoá kèm lý do (không bấm).
    const ex = root.querySelector('[data-act="export"]');
    const nRows = root.querySelectorAll('tbody tr[data-id]').length;
    add('8. Nút xuất CSV khớp dòng', !ex ? 'FAIL' : (nRows > 0) === !ex.disabled && !!ex.title ? 'PASS' : 'FAIL', '[data-act="export"]', `${nRows} dòng · nút ${ex ? (ex.disabled ? 'khoá' : 'mở') : 'không có'}`);
    add('7. Không tràn ngang', root.scrollWidth <= root.clientWidth + 1 ? 'PASS' : 'FAIL', '.bz-rhist-screen', `${tier} · ${innerWidth}px`);
  }

  console.log(`[lich-su-vai.selfcheck] ${location.origin + location.pathname} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((x) => x.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-003 task=S003-21-u6 surface=${location.pathname} tier=${tier} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
