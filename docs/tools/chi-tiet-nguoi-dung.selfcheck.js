// [2026-12-08 06:27 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4a — self-check trình duyệt màn "Chi tiết người dùng" (mockup u4) — CHỈ ĐỌC.
//
// Dùng ở đâu: app có gắn USER_ACTIONS + ROLE_ACTIONS của lõi và vẽ <UserDetail>. Đăng nhập bằng người có users:write, mở chi tiết một người
//   (app mẫu: bấm "Mở" ở màn Người dùng), đợi tải xong, dán cả tệp vào Console. Không ghi gì, không bấm nút; chạy lại bao nhiêu lần cũng được.
//   Không in email, tên, id, IP — chỉ số đếm và tên trạng thái.
// Kiểm gì: GET /api/v1/users/:id (id đọc từ URL: ?user= / #…/users/<id> / data-user-id) · không khoá bí mật trong hồ sơ / phiên · màn đã dựng (.bz-udetail) ·
//   trạng thái trên màn = máy chủ · nút đầu màn đúng bộ theo trạng thái (u4) · số phiên trên màn = máy chủ · nút ghi khoá có lý do · không tràn ngang.
(async () => {
  const rows = [];
  const add = (check, status, endpoint, detail) => rows.push({ check, status, endpoint, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const key = document.querySelector('meta[name="vi-du-key"]')?.content;
  const token = sessionStorage.getItem('bizcity.accessToken');
  const headers = token ? { authorization: `Bearer ${token}` } : key && !key.startsWith('__') ? { 'x-api-key': key } : {};
  const tier = innerWidth < 640 ? 'điện thoại' : innerWidth < 1024 ? 'máy tính bảng' : 'máy tính';
  // Bộ nút đầu màn có thể có (logout_all chỉ khi có phiên). [2026-12-08 06:40 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4b — reset_password luôn có (sheet của lõi)
  const ALLOWED = { active: 'reset_password,logout_all,lock', must_change_password: 'reset_password,logout_all,lock', temporarily_locked: 'clear_lockout,reset_password,logout_all,lock',
    invited: 'resend_invite,revoke_invite', locked: 'unlock', pending_approval: 'unlock' };

  let root = null; for (let i = 0; i < 24 && !(root = document.querySelector('.bz-udetail')); i++) await sleep(250);
  const qs = new URLSearchParams((location.hash.split('?')[1] ?? location.search.slice(1)));
  const id = qs.get('user') ?? (location.hash.match(/users\/([^/?#]+)/)?.[1]) ?? root?.closest('[data-user-id]')?.dataset.userId ?? null;
  if (!id) add('1. Đọc hồ sơ người dùng', 'SKIP', '/api/v1/users/:id', 'không thấy id trên URL — mở chi tiết một người rồi chạy lại');
  let b = null;
  if (id) {
    const api = `/api/v1/users/${encodeURIComponent(id)}`;
    const r = await fetch(api, { credentials: 'same-origin', headers });
    b = await r.json().catch(() => null);
    b = b?.data ?? b;
    add('1. Đọc hồ sơ người dùng', r.ok && b?.user ? 'PASS' : r.status === 401 || r.status === 403 ? 'SKIP' : 'FAIL', '/api/v1/users/:id',
      r.ok ? `trạng thái ${b?.user?.status ?? '?'} · ${b?.assignments?.length ?? '?'} lần gán · ${b?.sessions?.length ?? '?'} phiên` : r.status === 403 ? 'thiếu users:write' : r.status === 404 ? 'không có người này / app chưa gắn USER_ACTIONS' : `HTTP ${r.status}`);
    if (b?.user) {
      const keys = [...Object.keys(b.user), ...(b.sessions ?? []).flatMap((s) => Object.keys(s))];
      const bad = keys.filter((k) => /password|hash|token|secret|refresh/i.test(k));
      add('2. Không có khoá bí mật', bad.length ? 'FAIL' : 'PASS', '/api/v1/users/:id', bad.length ? `khoá nghi bí mật: ${[...new Set(bad)].join(', ')}` : 'không password/hash/token');
    }
  }

  if (!root) add('3. Màn Chi tiết người dùng', 'SKIP', '.bz-udetail', 'không phải màn chi tiết — mở chi tiết một người rồi chạy lại');
  else {
    for (let i = 0; i < 24 && document.querySelector('.bz-state[aria-busy="true"]'); i++) await sleep(250);
    const st = root.dataset.status;
    add('3. Trạng thái trên màn = máy chủ', !b?.user ? 'SKIP' : st === b.user.status ? 'PASS' : 'FAIL', '.bz-udetail[data-status]', `màn ${st} · máy chủ ${b?.user?.status ?? '—'}`);
    const got = [...root.querySelectorAll('.bz-page-actions [data-verb]')].map((x) => x.dataset.verb);
    const self = !!root.querySelector('.bz-udetail-status small');
    const want = (ALLOWED[st] ?? '').split(',').filter(Boolean);
    const odd = got.filter((v) => !want.includes(v));
    add('4. Nút đầu màn đúng theo trạng thái (u4)', self ? (got.length ? 'FAIL' : 'PASS') : odd.length ? 'FAIL' : 'PASS', '[data-verb]',
      self ? `chính mình · ${got.length} nút` : odd.length ? `nút lạ: ${odd.join(', ')}` : `${st}: ${got.join(', ') || 'không nút'}`);
    const shown = root.querySelectorAll('[data-session]').length;
    add('5. Số phiên trên màn = máy chủ', !b?.sessions ? 'SKIP' : shown === b.sessions.length ? 'PASS' : 'FAIL', '[data-session]', `màn ${shown} · máy chủ ${b?.sessions?.length ?? '—'}`);
    const lockedNoWhy = [...root.querySelectorAll('[data-verb][disabled], [data-act][disabled]')].filter((x) => !x.title && x.getAttribute('aria-busy') !== 'true');
    add('6. Nút ghi bị khoá có lý do', lockedNoWhy.length ? 'FAIL' : 'PASS', 'button[disabled]', lockedNoWhy.length ? `${lockedNoWhy.length} nút khoá không lý do` : 'mọi nút khoá đều có title');
    add('7. Không tràn ngang', root.scrollWidth <= root.clientWidth + 1 ? 'PASS' : 'FAIL', '.bz-udetail', `${tier} · ${innerWidth}px`);
  }

  console.log(`[chi-tiet-nguoi-dung.selfcheck] ${location.origin + location.pathname} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((x) => x.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-003 task=S003-21-u4a surface=${location.pathname} tier=${tier} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
