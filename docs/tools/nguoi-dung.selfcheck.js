// [2026-12-08 05:51 PM Johnny Chu - Chu Hoàng Anh] S003-21 u2 — self-check trình duyệt màn "Người dùng" (mockup u2) — CHỈ ĐỌC.
//
// Dùng ở đâu: app có gắn USER_ACTIONS + ROLE_ACTIONS của lõi và vẽ <UsersScreen> (app mẫu: mở màn Người dùng của app). Đăng nhập bằng người có users:write,
//   mở màn, đợi tải xong, dán cả tệp vào Console. Không ghi gì, không bấm nút; chạy lại bao nhiêu lần cũng được.
//   Không in email, tên, id, mã — chỉ số đếm và tên trạng thái.
// Kiểm gì: GET /api/v1/users (vỏ, không có khoá bí mật) · màn đã dựng (.bz-users) · số dòng trên trang = số dòng máy chủ (trang đầu) · mỗi trạng thái đúng bộ nút (u2) ·
//   nút ghi khoá thì có lý do · bộ lọc trên URL khớp chip · không tràn ngang (điện thoại 390 px: bảng thành thẻ).
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const key = document.querySelector('meta[name="vi-du-key"]')?.content;
  const token = sessionStorage.getItem('bizcity.accessToken');
  const headers = token ? { authorization: `Bearer ${token}` } : key && !key.startsWith('__') ? { 'x-api-key': key } : {};
  const tier = innerWidth < 640 ? 'điện thoại' : innerWidth < 1024 ? 'máy tính bảng' : 'máy tính';
  const VERBS = { active: 'open,lock', must_change_password: 'open,lock', invited: 'resend_invite,revoke_invite', temporarily_locked: 'open,clear_lockout', locked: 'open,unlock', pending_approval: 'open' };

  const qs = new URLSearchParams((location.hash.split('?')[1] ?? location.search.slice(1)));
  const api = `/api/v1/users${qs.toString() ? `?${qs}` : ''}`;
  const r = await fetch(api, { credentials: 'same-origin', headers });
  const b = await r.json().catch(() => null);
  const data = Array.isArray(b?.data) ? b.data : Array.isArray(b?.data?.data) ? b.data.data : null;
  add('1. Đọc danh sách người dùng', r.ok && data ? 'PASS' : r.status === 401 || r.status === 403 ? 'SKIP' : 'FAIL', '/api/v1/users', r.ok ? `${data?.length ?? '?'} dòng trang đầu` : r.status === 403 ? 'thiếu users:write — đăng nhập người quản trị' : r.status === 404 ? 'app chưa gắn USER_ACTIONS' : `HTTP ${r.status}`);
  if (data) {
    const bad = data.filter((x) => Object.keys(x).some((k) => /password|hash|token|secret/i.test(k)));
    add('2. Không có khoá bí mật trong dòng', bad.length ? 'FAIL' : 'PASS', '/api/v1/users', bad.length ? `${bad.length} dòng có khoá nghi bí mật` : 'không password/hash/token');
  }

  let root = null; for (let i = 0; i < 24 && !(root = document.querySelector('.bz-users')); i++) await sleep(250);
  if (!root) add('3. Màn Người dùng', 'SKIP', '.bz-users', 'không phải màn Người dùng — mở màn rồi chạy lại');
  else {
    for (let i = 0; i < 24 && root.querySelector('.bz-state[aria-busy], [aria-busy="true"].bz-state'); i++) await sleep(250);
    const marks = [...root.querySelectorAll('[data-status]')];
    add('3. Số dòng trên trang = máy chủ', !data ? 'SKIP' : marks.length === data.length || marks.length > data.length ? 'PASS' : 'FAIL', '[data-status]', `trang ${marks.length} · máy chủ ${data?.length ?? '—'} (tải thêm ⇒ trang nhiều hơn)`);
    const wrong = [];
    for (const m of marks) {
      const row = m.closest('tr') ?? m.closest('[role="row"]') ?? m.parentElement?.parentElement;
      const got = [...(row?.querySelectorAll('[data-verb]') ?? [])].map((x) => x.dataset.verb);
      const self = row?.textContent.includes('Không tự sửa chính mình');
      const want = (VERBS[m.dataset.status] ?? 'open').split(',');
      if (!self && got.some((v) => !want.includes(v))) wrong.push(m.dataset.status);
    }
    add('4. Nút đúng theo trạng thái (u2)', marks.length ? (wrong.length ? 'FAIL' : 'PASS') : 'SKIP', '[data-verb]', wrong.length ? `lệch: ${[...new Set(wrong)].join(', ')}` : [...new Set(marks.map((m) => m.dataset.status))].join(' · '));
    const lockedNoWhy = [...root.querySelectorAll('[data-verb][disabled], [data-act][disabled]')].filter((x) => !x.title && x.getAttribute('aria-busy') !== 'true');
    add('5. Nút ghi bị khoá có lý do', lockedNoWhy.length ? 'FAIL' : 'PASS', 'button[disabled]', lockedNoWhy.length ? `${lockedNoWhy.length} nút khoá không lý do` : 'mọi nút khoá đều có title');
    const fs = [...qs.keys()].filter((k) => k.startsWith('f.')).length;
    const chips = root.querySelectorAll('.bz-chip:not(.bz-chip-add)').length;
    add('6. Bộ lọc trên URL = chip', fs === chips ? 'PASS' : 'FAIL', '?f.* · .bz-chip', `URL ${fs} · chip ${chips}`);
    add('7. Không tràn ngang', root.scrollWidth <= root.clientWidth + 1 ? 'PASS' : 'FAIL', '.bz-users', `${tier} · ${innerWidth}px`);
  }

  console.log(`[nguoi-dung.selfcheck] ${location.origin + location.pathname}${location.hash} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((x) => x.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-003 task=S003-21-u2 surface=${location.hash || location.pathname} tier=${tier} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
