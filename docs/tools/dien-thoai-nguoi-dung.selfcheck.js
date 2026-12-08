// [2026-12-08 08:53 PM Johnny Chu - Chu Hoàng Anh] S003-21 u8a — self-check trình duyệt "điện thoại 390 px" (mockup u8) cho các màn người dùng và vai — CHỈ ĐỌC.
//
// Dùng ở đâu: DevTools → bật thanh thiết bị (Ctrl+Shift+M) → 390 × 844, rồi mở MỘT trong các màn: đăng nhập, Người dùng, Chi tiết người dùng, Vai & quyền, Lịch sử vai.
//   Muốn kiểm sheet đáy: mở sẵn một sheet (vd "Gán vai…", "＋ Tạo vai…") rồi mới dán. Dán cả tệp vào Console. Không bấm, không ghi gì; chạy lại bao nhiêu lần cũng được.
//   Chỉ in số đếm, lớp và data-act của phần tử (không tên người, không email, không dữ liệu dòng).
// Kiểm gì: bề rộng ≤ 640 px (khác ⇒ SKIP cả bộ) · không tràn ngang cả trang · nút / ô nhập nhìn thấy trong màn cao ≥ 44 px · danh sách người dùng thành thẻ (ẩn đầu bảng)
//   · sheet đang mở bám đáy màn, rộng hết màn, nút ở chân ≥ 44 px · hộp xác nhận (nếu mở) vẫn ở giữa màn.
(async () => {
  const rows = [];
  const add = (check, status, where, detail) => rows.push({ check, status, where, detail: String(detail ?? '').slice(0, 120) });
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const W = innerWidth, H = innerHeight;
  const screens = ['.bz-signin', '.bz-users', '.bz-udetail', '.bz-roles', '.bz-rhist-screen'];
  const seen = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const tag = (el) => `${el.tagName.toLowerCase()}${el.dataset.act ? `[data-act=${el.dataset.act}]` : ''}${el.classList.length ? `.${[...el.classList].slice(0, 2).join('.')}` : ''}`;
  const small = (els) => els.filter((el) => seen(el) && Math.round(el.getBoundingClientRect().height) < 44);

  if (W > 640) {
    add('0. Bề rộng điện thoại', 'SKIP', 'window', `${W}px > 640 — bật thanh thiết bị 390 × 844 rồi chạy lại`);
  } else {
    add('0. Bề rộng điện thoại', 'PASS', 'window', `${W} × ${H}px`);
    for (let i = 0; i < 20 && document.querySelector('[aria-busy="true"]'); i++) await sleep(250);
    const over = document.documentElement.scrollWidth - W;
    add('1. Không tràn ngang cả trang', over <= 1 ? 'PASS' : 'FAIL', 'document', over <= 1 ? 'vừa khung' : `tràn ${over}px`);
    const root = screens.map((s) => document.querySelector(s)).find(Boolean);
    if (!root) add('2. Nút / ô 44 px trong màn', 'SKIP', screens.join(' '), 'không thấy màn người dùng / vai nào — mở màn rồi chạy lại');
    else {
      const bad = small([...root.querySelectorAll('button, a.bz-btn, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select')]);
      add('2. Nút / ô 44 px trong màn', bad.length ? 'FAIL' : 'PASS', `${root.className.split(' ')[0]} button,input,select`,
        bad.length ? `${bad.length} phần tử thấp hơn 44px: ${bad.slice(0, 3).map(tag).join(' · ')}` : 'mọi phần tử chạm ≥ 44px');
    }
    const users = document.querySelector('.bz-users');
    const thead = users?.querySelector('thead');
    add('3. Danh sách người dùng thành thẻ', !users ? 'SKIP' : !thead || getComputedStyle(thead).display === 'none' ? 'PASS' : 'FAIL', '.bz-users thead',
      !users ? 'không ở màn Người dùng' : thead && getComputedStyle(thead).display !== 'none' ? 'đầu bảng còn hiện' : 'đầu bảng ẩn, mỗi người một thẻ');
    const panel = document.querySelector('.bz-overlay:not(.bz-overlay-center) > .bz-panel');
    if (!panel) add('4. Sheet bám đáy màn', 'SKIP', '.bz-overlay > .bz-panel', 'chưa mở sheet nào — mở "Gán vai…" / "＋ Tạo vai…" rồi chạy lại');
    else {
      const r = panel.getBoundingClientRect();
      const ok = Math.abs(r.bottom - H) <= 2 && r.width >= W - 2;
      add('4. Sheet bám đáy màn', ok ? 'PASS' : 'FAIL', '.bz-panel', `đáy ${Math.round(r.bottom)}/${H}px · rộng ${Math.round(r.width)}/${W}px · cao ${Math.round(r.height)}px`);
      const fb = small([...panel.querySelectorAll('footer button, header button')]);
      add('5. Nút trong sheet 44 px', fb.length ? 'FAIL' : 'PASS', '.bz-panel footer/header button', fb.length ? `${fb.length} nút thấp: ${fb.slice(0, 3).map(tag).join(' · ')}` : 'đủ cỡ chạm');
    }
    const dlg = document.querySelector('.bz-overlay-center > *');
    if (dlg) {
      const r = dlg.getBoundingClientRect();
      const mid = Math.abs((r.top + r.bottom) / 2 - H / 2) <= H * 0.15;
      add('6. Hộp xác nhận ở giữa màn', mid ? 'PASS' : 'FAIL', '.bz-overlay-center', `tâm ${Math.round((r.top + r.bottom) / 2)} · giữa màn ${Math.round(H / 2)}`);
    } else add('6. Hộp xác nhận ở giữa màn', 'SKIP', '.bz-overlay-center', 'không có hộp xác nhận đang mở');
  }

  console.log(`[dien-thoai-nguoi-dung.selfcheck] ${location.origin + location.pathname} · ${new Date().toISOString()}`);
  console.table(rows);
  const n = (s) => rows.filter((x) => x.status === s).length;
  console.log(`[claude-handoff] phase=PHASE-003 task=S003-21-u8 surface=${location.pathname} tier=${W <= 640 ? 'điện thoại' : 'không phải điện thoại'} width=${W} pass=${n('PASS')} failed=${n('FAIL')} skipped=${n('SKIP')}`);
})();
