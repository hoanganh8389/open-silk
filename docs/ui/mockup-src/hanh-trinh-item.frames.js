/* [2026-12-06 02:30 AM Johnny Chu - Chu Hoàng Anh] UIF-UI-0 — nội dung các khung j0…j11 của hanh-trinh-item.html (dữ liệu + hàm vẽ dùng chung nằm ở file HTML để số liệu không lệch giữa các khung). Mockup, không phải mã giao diện. */
const $ = (id) => document.getElementById(id);
const IA = ITEMS.A, IB = ITEMS.B;
const pin = (n, st = '') => `<b class="ij-pin" style="${st || 'left:-9px;top:-9px'}">${n}</b>`;
const crumb = (it, tail = 'Hành trình') => `<div class="ij-crumb">Danh mục › Mặt hàng › <b>${it.code}</b> › ${tail}</div>`;
const head = (it, o = {}) => `<div class="ij-head ${o.p ? 'pinned' : ''}" style="${o.p ? 'position:relative' : ''}">${o.p ? pin(1) : ''}<h1>Hành trình</h1><span class="ds-tag p">${it.name}</span><span class="sp"></span>
  <button class="ds-btn">🔗 Sao chép liên kết</button><button class="ds-btn">Mở mặt hàng</button><button class="ds-btn ${o.busy ? 'off' : ''}">⟳ Đọc lại</button></div>`;
const idCard = (it, o = {}) => `<div class="ds-card ij-id" style="${o.p ? 'position:relative' : ''}">${o.p ? pin(2) : ''}
  <div class="nm">${it.name}<span class="ds-tag ok">${it.st}</span></div>
  <div class="meta"><span class="ij-k mono"><i>Mã</i> ${it.code}</span><span class="ij-k mono"><i>item_id</i> ${it.id} ⧉</span></div>
  <div class="meta"><span class="ds-tag p" title="Loại vật phẩm + phiên bản ĐÃ GHIM lúc gán (cc_items.type_key / type_version)">Loại ${it.tk} · v${it.tv} (ghim)</span>${it.tvNew > it.tv ? `<span class="ds-tag w">Loại đã có v${it.tvNew} — mặt hàng này vẫn theo v${it.tv}</span>` : ''}<span class="ij-k"><i>Hồ sơ</i> ${it.profile}</span></div></div>`;
const covCard = (docs, o = {}) => docs
  ? `<div class="ds-card ij-cov docs" style="${o.p ? 'position:relative' : ''}">${o.p ? pin(3) : ''}<b><span class="ds-tag w">Chỉ theo chứng từ</span> chưa có hành trình theo mặt hàng</b><small>App chưa cấp cổng <span class="mono">ITEM_JOURNEY</span>. Bạn vẫn tra được chuỗi chứng từ từ một mã chứng từ. Màn không dựng dòng thời gian giả.</small></div>`
  : `<div class="ds-card ij-cov" style="${o.p ? 'position:relative' : ''}">${o.p ? pin(3) : ''}<b><span class="ds-tag ok">✓ Theo mặt hàng</span> đọc từ dòng của app</b><small>Nguồn: cổng <span class="mono">ITEM_JOURNEY</span> của app · ${o.n || 6} bước đã tải${o.more ? ' · còn nữa' : ' · đã hết'}. <b>Không có số tiền ở màn này</b> — giá trị xem ở sổ kế toán.</small></div>`;
const filterBar = (o = {}) => `<div class="ij-tl-head" style="${o.p ? 'position:relative' : ''}">${o.p ? pin(6) : ''}
  <span class="ij-fi search">🔍 Tìm chứng từ, serial, người giữ… <span class="mono" style="margin-left:auto">/</span></span>
  <span class="ij-fi ${o.on ? 'on' : ''}">Nhóm bước ▾${o.on ? ': Điều chuyển, Thu hồi' : ''}</span><span class="ij-fi ${o.on ? 'on' : ''}">Thời gian ▾${o.on ? ': 20/11 → 06/12' : ''}</span><span class="ij-fi ${o.on ? 'on' : ''}">Người giữ ▾${o.on ? ': NV-014' : ''}</span><span class="ij-fi">Nơi ▾</span>
  <span class="ij-fi">⚙ Tất cả bộ lọc${o.on ? ' (3)' : ''}</span><span style="margin-left:auto;font-size:13px;color:var(--muted-foreground)">${o.count || 'Cũ → mới · 6 bước'}</span></div>`;
const tlRows = (items, o = {}) => items.map((e, i) => stepCard(e, { sel: o.sel === i, foc: o.foc === i, last: i === items.length - 1 })).join('');
const rail = (e, it, o = {}) => {
  const d = dt(e.at); const role = e.link ? ROLE[e.link] : null;
  return `<aside class="ds-card ij-rail" style="${o.p ? 'position:relative' : ''}">${o.p ? pin(10) : ''}<h3>Chi tiết bước <small>${e.tr}</small></h3>
   <dl class="ij-kv">
    <dt>Bước</dt><dd><b>${CAP[e.tr] || e.tr}</b> <span class="ij-k mono">${e.tr}</span></dd>
    <dt>Chuyển trạng thái</dt><dd class="ij-arrow">${sc(e.from)}<span class="a">→</span>${sc(e.to)}</dd>
    <dt>Số lượng</dt><dd><b>${e.qty} ${e.uom}</b></dd>
    <dt>Thời điểm</dt><dd>${d.d}/${d.y} ${d.h} <span class="muted" style="color:var(--muted-foreground)">(giờ Việt Nam, +07:00)</span></dd>
    <dt>Chứng từ</dt><dd><span class="ij-doc">${e.doc}</span><div class="ij-rowflex" style="margin-top:6px"><button class="ds-btn sm">Mở chứng từ ↗</button><button class="ds-btn sm pri" ${o.p ? '' : ''}>Chuỗi chứng từ ▸</button></div></dd>
    <dt>Nối chứng từ trước</dt><dd>${role ? `<span class="ij-k">${role[0]} ${role[1]}</span> <span class="muted" style="color:var(--muted-foreground);font-size:12.5px">suy từ hồ sơ vàng — mục hành trình không mang trường này</span>` : '— bước đầu, không có chứng từ trước'}</dd>
    <dt>Mục đích</dt><dd>${e.purpose || '—'}</dd>
    <dt>Định danh</dt><dd class="ij-rowflex">${keys(e) || '—'}</dd>
    <dt>Loại · phiên bản</dt><dd>${e.tk} · v${e.tv} <span class="ds-tag ok">✓ bước thuộc loại</span></dd>
   </dl>
   <div class="ij-sec"><h4>Chưa có ở API — đề xuất, chờ chủ chốt</h4>
    <div class="ij-rowflex"><span class="ij-miss"><em>chưa có</em> Người thực hiện</span><span class="ij-miss"><em>chưa có</em> Đã đối chiếu số lượng (stateVerified)</span><span class="ij-miss"><em>chưa có</em> Trạng thái chứng từ</span><span class="ij-miss"><em>chưa có</em> Ghi chú / lý do</span><span class="ij-miss"><em>chưa có</em> Vai liên kết trong mục</span></div></div>
  </aside>`;
};
const done = (items) => [...new Set(items.flatMap((e) => [e.from, e.to]))];
const mapCard = (it, items, o = {}) => `<div class="ds-card ij-map" style="${o.p ? 'position:relative' : ''}">${o.p ? pin(5) : ''}<h3>Bản đồ vòng đời <span class="ds-tag p">${it.profile}</span><small>hồ sơ vàng · loại ${it.tk} v${it.tv} · ✓ đã đi · ◉ đang ở · ○ chưa tới</small></h3>${stateMap(it.profile, items.at(-1).to, done(items), { dates: it === IA ? DATES_A : undefined })}</div>`;
const page = (it, items, o = {}) => `${crumb(it)}${head(it, o)}
  <div class="ij-top">${idCard(it, o)}${covCard(false, { ...o, n: items.length })}</div>
  <div style="position:relative">${o.p ? pin(4) : ''}${summary(items, items.at(-1))}</div>
  ${mapCard(it, items, o)}
  <div class="ij-cols"><section class="ds-card ij-tl" style="${o.p ? 'position:relative' : ''}">${o.p ? pin(7) : ''}${filterBar(o)}
   <div class="ij-list">${o.p ? '<div style="position:relative;height:0">' + pin(8, 'left:62px;top:14px') + '</div>' : ''}${tlRows(items, { sel: items.length - 1 })}</div>
   <div class="ij-more" style="${o.p ? 'position:relative' : ''}">${o.p ? pin(9, 'left:calc(50% - 160px);top:8px') : ''}Đã tải ${items.length} / ${items.length} · hết</div></section>
   ${rail(items.at(-1), it, o)}</div>`;

/* ---------- j0 giải phẫu ---------- */
$('m0').innerHTML = page(IA, A, { p: true });
$('lg0').innerHTML = `<h3>Giải phẫu — dữ liệu từ đâu, luật nào</h3><ol>
 <li><i>1</i><span><b>Đường dẫn + tiêu đề + nút.</b> Quyền <code>documents:read</code>. "Đọc lại" gọi lại <code>core.item.journey</code> — màn <b>không tự làm mới</b>. URL: <code>#/mat-hang/&lt;item_id&gt;/hanh-trinh</code> (R-ROUTE).</span></li>
 <li><i>2</i><span><b>Thẻ định danh.</b> Từ mặt hàng (<code>catalog.item.*</code>): tên, mã, <code>item_id</code>, trạng thái danh mục, <code>type_key</code> + <code>type_version</code> đã ghim. <b>Không</b> nằm trong <code>core.item.journey</code>.</span></li>
 <li><i>3</i><span><b>Phạm vi dữ liệu</b> = <code>coverage</code>: <code>by-item</code> hoặc <code>docs-only</code> + <code>note</code>. Nói thật, không giả vờ đầy đủ (Q-UIF-12).</span></li>
 <li><i>4</i><span><b>Dải tóm tắt.</b> Tính ở máy khách <u>chỉ từ các mục đã tải</u>; còn <code>nextCursor</code> thì hiện "còn nữa". Không có số tiền (UIF-R07).</span></li>
 <li><i>5</i><span><b>Bản đồ vòng đời.</b> Hồ sơ vàng của loại@phiên bản + trường <code>to</code> của các mục. "Trạng thái hiện tại" = <code>to</code> của bước cuối nhìn thấy.</span></li>
 <li><i>6</i><span><b>Thanh lọc.</b> Máy chủ chỉ nhận <code>item_id</code>, <code>cursor</code>, <code>limit</code>; các lọc còn lại <b>lọc trên mục đã tải</b>, ghi trên URL.</span></li>
 <li><i>7</i><span><b>Dòng thời gian.</b> <code>entries</code> cũ → mới theo <code>at</code> (thời điểm thật). Chấm xanh: bước thường · vàng: đảo · đỏ nét đứt: <code>known = false</code>.</span></li>
 <li><i>8</i><span><b>Thẻ một bước.</b> Nhãn = nhãn năng lực hồ sơ vàng; <code>from → to</code>; <code>qty uom</code>; <code>doc_ref</code>; chip khoá; vai liên kết suy từ hồ sơ vàng.</span></li>
 <li><i>9</i><span><b>Tải thêm / hết.</b> <code>nextCursor</code>; mặc định 50, trần 200 mục / lần.</span></li>
 <li><i>10</i><span><b>Chi tiết bước.</b> Trường thật + ô <u>nét đứt</u> là trường API <b>chưa có</b> (người thực hiện, stateVerified…).</span></li>
 </ol>
 <p style="margin:10px 0 0;font-size:12.5px;color:var(--muted-foreground)">Màn chỉ ĐỌC: không nút ghi, không xác nhận gõ lại. Giá trị tiền và bút toán nằm ở sổ kế toán, không ở đây. Chân trang <code>OpenSilkFooter</code> (R-UX-13).</p>`;

/* ---------- j1 tổng quan ---------- */
$('m1').innerHTML = page(IA, A, {});

/* ---------- j2 hàng theo serial: gộp, đảo, bước lạ ---------- */
const groupCard = (rows, expanded, label) => {
  const e0 = rows[0]; const d = dt(e0.at);
  const lines = rows.slice(0, expanded).map((e) => `<div class="m" style="padding:2px 0">${kchip('Serial', e.serial)}${kchip('Lô', e.lot)}<span style="margin-left:auto;font-weight:700;color:var(--foreground)">${e.qty} ${e.uom}</span></div>`).join('');
  return `<div class="ij-row"><div class="tm"><b>${d.d}/${d.y}</b>${d.h}</div><div class="rl"><i></i></div>
   <div class="ij-card" tabindex="0"><div class="t"><b>${label}</b><span class="ij-k mono">${e0.tr}</span><span class="ds-tag p">${rows.length} dòng cùng chứng từ</span><span class="q">${rows.length} ${e0.uom}</span></div>
   <div class="m"><span class="ij-arrow">${sc(e0.from)}<span class="a">→</span>${sc(e0.to)}</span><span class="ij-doc">${e0.doc}</span><span class="ij-k">${ROLE.source[0]} ${ROLE.source[1]}</span>${kchip('Nơi', e0.location)}</div>
   ${lines}${rows.length > expanded ? `<div class="m"><button class="ds-btn sm">▾ Xem thêm ${rows.length - expanded} dòng</button><span class="ij-miss" style="border-style:solid">gộp theo <span class="mono">doc_ref</span> ở máy khách — mỗi dòng vẫn là một mục của API</span></div>` : ''}</div></div>`;
};
const byDoc = (arr) => { const g = []; arr.forEach((e) => { const l = g.at(-1); if (l && l[0].doc === e.doc && l[0].tr === e.tr) l.push(e); else g.push([e]); }); return g; };
const groups = byDoc(B);
const bHtml = groups.map((g, i) => (g.length > 1 && g[0].tr === 'nhap_kho') ? groupCard(g, 3, CAP[g[0].tr]) : g.length > 1 ? groupCard(g, g.length, CAP[g[0].tr]) : stepCard(g[0], { last: i === groups.length - 1, foc: g[0].tr === 'khach_tra' })).join('');
$('m2').innerHTML = `${crumb(IB)}${head(IB)}<div class="ij-top">${idCard(IB)}${covCard(false, { n: B.length, more: true })}</div>${summary(B, B.at(-1), { loc: 'CN01', holder: '—' })}
  <section class="ds-card ij-tl">${filterBar({ count: 'Cũ → mới · 17 mục đã tải · gộp thành 6 thẻ' })}<div class="ij-list">${bHtml}</div>
  <div class="ij-more"><span>Đã tải 17 mục — <b>còn nữa</b></span><button class="ds-btn sm pri">Tải thêm (tối đa 50)</button><span style="color:var(--subtle-foreground)">dùng <span class="mono">nextCursor</span> của cổng</span></div></section>`;

/* ---------- j3 ngăn chuỗi chứng từ ---------- */
$('m3').innerHTML = page(IA, A, {});
const node = (k, ttl, sub, o = {}) => `<div class="ij-node ${o.c || ''}"><i>${k}</i><div class="ij-nc"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>${ttl}</b>${o.chip || ''}${o.right ? `<span style="margin-left:auto;font-size:12px;color:var(--muted-foreground)">${o.right}</span>` : ''}</div><div style="font-size:13px;color:var(--muted-foreground)">${sub}</div>${o.extra || ''}</div></div>`;
const edge = (role, txt) => `<div class="ij-edge"><b>${ROLE[role][0]} ${ROLE[role][1]}</b> ${txt}</div>`;
const st = (g, t) => `<span class="ij-sc ${g}">${t}</span>`;
$('dr3').innerHTML = `<header><b>Chuỗi chứng từ</b><span class="ij-doc" style="justify-self:start">ketoan.asset_recall:TH-2026-0012</span><small>core.trace.lookup · độ sâu 5 · 8 nút: 6 thấy được · 1 ngoài phạm vi · 1 ở app khác · không bị cắt (8 / 100 nút)</small>
   <div class="ij-rowflex" style="margin-top:6px"><span class="ij-fi">Độ sâu: 5 ▾</span><span class="ij-fi on">Hai chiều</span><span class="ij-fi">Chỉ phía trước</span><span class="ij-fi">⧉ Sao chép liên kết</span></div></header>
  <div class="ij-chain">
   ${node('T', 'Thu hồi TS · TH-2026-0012', '02/12/2026 · Phòng Hành chính CN02', { c: 'cur', chip: st('hold', 'Hoàn tất'), right: 'v1 · 📎 1' })}
   ${edge('source', 'lập từ')}
   ${node('Đ', 'Điều chuyển · DC-2026-0033', '28/11/2026 · CN01 → CN02', { chip: st('hold', 'Hoàn tất'), right: 'v2 · 2 phiên bản · 📎 0' })}
   ${edge('source', 'lập từ')}
   ${node('D', 'Đưa vào dùng · SD-2026-0090', '12/11/2026 · giao cho NV-014', { chip: st('hold', 'Hoàn tất'), right: 'v1' })}
   ${edge('source', 'lập từ')}
   ${node('G', 'Ghi tăng TS · GT-2026-0051', '10/11/2026 · serial SN-TTP247-00391', { chip: st('hold', 'Hoàn tất'), right: 'v1 · 📎 2', extra: '<div style="font-size:12.5px"><span class="ij-k">Đã gửi tới open-ketoan · biên nhận: đã nhận</span></div>' })}
   ${edge('ledger', 'sinh sự việc kế toán')}
   ${node('S', 'ledger.event:ketoan:GT-2026-0051', 'CSDL này không giữ — chỉ thấy qua liên kết', { c: 'ext', chip: '<span class="ds-tag w">App khác</span>', extra: '<div style="font-size:12.5px;color:#7a5b00">Hỏi tiếp ở <b>open-ketoan</b> (bản cài đã nhận gói gắn mã này) — <u>mở chuỗi ở đó</u></div>' })}
   ${edge('source', 'lập từ (ngược lên)')}
   ${node('N', 'Phiếu nhận · NH-2026-0388', '10/11/2026 · KHO-TONG', { chip: st('hold', 'Hoàn tất'), right: 'v1 · 📎 3' })}
   ${edge('source', 'cùng phiếu nhận với')}
   ${node('?', 'Không xem được', 'hidden-1 · chứng từ ngoài phạm vi chi nhánh của bạn — không hiện mã, loại hay dữ liệu', { c: 'hid', chip: '<span class="ds-tag">Ngoài phạm vi</span>' })}
  </div>
  <footer style="padding:12px 18px;border-top:1px solid var(--border);display:flex;gap:8px;align-items:center"><span style="font-size:13px;color:var(--muted-foreground)">Chỉ đọc · chuỗi dựng từ <span class="mono">document_links</span> hai chiều</span><span style="margin-left:auto" class="ds-btn">Đóng <span class="mono" style="font-weight:500">Esc</span></span></footer>`;

/* ---------- j4 chi tiết bước (bước ghi tăng — vai ledger) ---------- */
const e4 = A[2];
$('m4').innerHTML = `${crumb(IA)}${head(IA)}<div class="ij-cols" style="grid-template-columns:1fr 560px">
  <section class="ds-card ij-tl">${filterBar({ count: 'Cũ → mới · 6 bước' })}<div class="ij-list">${tlRows(A, { sel: 2 })}</div><div class="ij-more">Đã tải 6 / 6 · hết</div></section>
  ${rail(e4, IA, {})}</div>
  <div class="ds-card" style="padding:12px 18px;border-left:4px solid var(--primary)"><b>Vì sao bước này mang "▤ ghi sổ"?</b> <span style="color:var(--muted-foreground);font-size:14px">Theo hồ sơ vàng, <span class="mono">ghi_tang</span> nối chứng từ nghiệm thu bằng vai <b>ledger</b>: chứng từ sinh sự việc kế toán. Số tiền, nguyên giá, khấu hao và bút toán <b>không</b> hiện ở màn này — mở sổ kế toán qua "Chuỗi chứng từ ▸" (nút trỏ tới nút <span class="mono">ledger.event</span> ở app kế toán).</span></div>`;

/* ---------- j5 docs-only ---------- */
$('m5').innerHTML = `${crumb(IA)}${head(IA)}<div class="ij-top">${idCard(IA)}${covCard(true)}</div>
  <section class="ds-card" style="padding:0"><div class="ij-state" style="min-height:260px"><div style="font-size:40px">🧭</div><h4>Hành trình theo mặt hàng chưa có ở app này</h4>
   <p>App <b>Open Kế Toán</b> chưa cấp cổng <span class="mono">ITEM_JOURNEY</span>, nên Open Silk không biết mặt hàng này đã đi qua những bước nào. Bạn vẫn <b>tra được theo chứng từ</b>: nhập mã một chứng từ đã biết để xem chuỗi liên kết của nó.</p>
   <div class="ij-rowflex" style="justify-content:center"><span class="ij-fi search" style="min-width:420px;height:40px">🔍 Mã chứng từ, ví dụ ketoan.po:PO-2026-0412</span><button class="ds-btn pri">Tra chuỗi chứng từ</button></div>
   <span class="ij-miss"><em>dành cho người phát triển app</em> cấp cổng <span class="mono">ITEM_JOURNEY</span> để có hành trình theo mặt hàng — xem PHASE-005 · 32 §9</span></div></section>
  <section class="ds-card" style="padding:12px 18px"><div style="font-weight:700;margin-bottom:6px">Ví dụ kết quả tra: chuỗi của <span class="ij-doc">ketoan.po:PO-2026-0412</span> <span class="ds-tag">3 nút thấy được</span></div>
   <div class="ij-rowflex"><span class="ij-doc">PO-2026-0412</span><span class="ij-k">↳ lập từ ngược</span><span class="ij-doc">NH-2026-0388</span><span class="ij-k">↳</span><span class="ij-doc">GT-2026-0051</span><span style="margin-left:auto;color:var(--muted-foreground);font-size:13px">chuỗi theo chứng từ — <b>không</b> nói được "mặt hàng nào đã đi qua"</span></div></section>`;

/* ---------- j6 bộ lọc + URL ---------- */
const fil = A.filter((e) => ['dieu_chuyen', 'thu_hoi'].includes(e.tr) && e.holder === 'NV-014');
$('m6').innerHTML = `${crumb(IA)}<div class="ij-url" aria-label="URL hiện tại">…/#/mat-hang/${IA.id}/hanh-trinh?nhom=dieu_chuyen,thu_hoi&amp;tu=2026-11-20&amp;den=2026-12-06&amp;giu=NV-014&amp;chon=ketoan.asset_recall:TH-2026-0012</div>
  ${head(IA)}
  <div class="ij-cols" style="grid-template-columns:1fr 520px"><section class="ds-card ij-tl">${filterBar({ on: true, count: 'Hiện 2 / 6 mục đã tải · đã tải hết' })}
   <div class="ij-list">${tlRows(fil, { sel: 1 })}</div><div class="ij-more">Ẩn 4 mục theo bộ lọc · <u>Xoá bộ lọc</u></div></section>
   <aside class="ds-card" style="padding:0"><h3 style="margin:0;padding:12px 16px;border-bottom:1px solid var(--border);font-size:15px;display:flex;gap:8px;align-items:center">Tất cả bộ lọc <span class="ds-tag p">3 đang bật</span><span style="margin-left:auto" class="ds-btn sm">Đặt lại</span></h3>
   <table class="ij-t" style="margin:4px 8px 8px;width:calc(100% - 16px)"><thead><tr><th>Bộ lọc</th><th>Giá trị</th><th>Chạy ở</th></tr></thead><tbody>
    <tr><td><b>Nhóm bước</b></td><td>Điều chuyển, Thu hồi <span class="ij-k mono">dieu_chuyen · thu_hoi</span></td><td><span class="ds-tag">máy khách</span></td></tr>
    <tr><td><b>Thời gian</b></td><td>20/11/2026 → 06/12/2026</td><td><span class="ds-tag">máy khách</span></td></tr>
    <tr><td><b>Người giữ</b></td><td>NV-014</td><td><span class="ds-tag">máy khách</span></td></tr>
    <tr><td>Nơi</td><td>—</td><td><span class="ds-tag">máy khách</span></td></tr>
    <tr><td>Chứng từ</td><td>— (tìm theo mã)</td><td><span class="ds-tag">máy khách</span></td></tr>
    <tr><td>Chỉ bước đảo / điều chỉnh</td><td>Tắt</td><td><span class="ds-tag">máy khách</span></td></tr>
    <tr><td>Bước lạ (known = false)</td><td>Tắt</td><td><span class="ds-tag">máy khách</span></td></tr>
    <tr><td><b>item_id · cursor · limit</b></td><td>luôn gửi</td><td><span class="ds-tag ok">máy chủ</span></td></tr></tbody></table>
   <div style="padding:0 16px 14px;display:grid;gap:8px"><div class="ij-warn" style="background:var(--warning-soft);border-color:#ecd9a3;color:#6b4f00"><b>!</b><span>Lọc ở máy khách chỉ thấy các mục <b>đã tải</b>. Khi còn <span class="mono">nextCursor</span>, thanh lọc hiện "đã tải N — còn nữa" và gợi ý <b>Tải thêm</b>, không nói "không có kết quả".</span></div>
    <span class="ij-miss"><em>chưa có</em> lọc ở máy chủ theo nhóm / thời gian — cần mở rộng <span class="mono">core.item.journey</span> (đề xuất)</span></div></aside></div>`;

/* ---------- j7 trạng thái ---------- */
const cell = (ttl, body, bd = '') => `<div class="ds-card" style="padding:0;display:grid;grid-template-rows:auto 1fr"><div style="padding:8px 14px;border-bottom:1px solid var(--border);font-weight:700;font-size:14px;display:flex;gap:8px;align-items:center">${ttl}</div><div ${bd}>${body}</div></div>`;
$('m7').innerHTML = `${crumb(IA)}${head(IA, { busy: true })}<div class="ij-grid4" style="grid-template-columns:repeat(3,1fr);gap:14px">
  ${cell('① Đang tải <span class="ds-tag">R-UX-5</span>', `<div class="ij-sk" role="status" aria-live="polite" aria-label="Đang đọc hành trình"><i class="s"></i><i></i><i></i><i></i><span style="font-size:13px;color:var(--muted-foreground)">Đang đọc hành trình… khung dòng thời gian giữ chỗ, nút "Đọc lại" khoá</span></div>`)}
  ${cell('② Trống — mặt hàng chưa có bước nào', `<div class="ij-state"><div style="font-size:36px">🗒</div><h4>Chưa có bước vòng đời nào</h4><p>App có cổng <span class="mono">ITEM_JOURNEY</span> nhưng chưa ghi bước nào cho mặt hàng này. Bước đầu thường là <b>Mua</b>; hành trình sẽ hiện khi chứng từ đầu tiên được ghi.</p><button class="ds-btn">Mở mặt hàng</button></div>`)}
  ${cell('③ Lỗi — có cổng nhưng trả sai khuôn', `<div class="ij-state" style="padding:14px 16px"><div class="ij-err"><b>Không đọc được hành trình</b><dl class="cd"><dt>Mã</dt><dd class="mono">ITEM_JOURNEY_BAD</dd><dt>Điều gì xảy ra</dt><dd>App trả dữ liệu sai khuôn: có khoá <span class="mono">price</span> (hành trình không được mang giá).</dd><dt>Cách sửa</dt><dd>Báo người phụ trách app sửa cổng <span class="mono">ITEM_JOURNEY</span>. Lỗi của app, không phải của bạn.</dd><dt>Mã trợ giúp</dt><dd class="mono">journey_port_bad · r-9f3a21</dd></dl><div class="ij-rowflex"><button class="ds-btn sm">⟳ Thử lại</button><button class="ds-btn sm">Tra theo chứng từ</button></div></div>
    <span class="ij-miss"><em>chưa có ở lõi</em> hôm nay cổng sai khuôn ném lỗi thường (500) — để đủ <b>bốn trường</b> (R-ERROR-UX) cần mã lỗi riêng trong danh mục lỗi</span></div>`)}
  ${cell('④ Không có quyền', `<div class="ij-state"><div style="font-size:36px">🔒</div><h4>Bạn chưa có quyền xem hành trình</h4><p>Cần quyền <span class="mono">documents:read</span>. Nhờ chủ đơn vị hoặc người quản trị vai trò cấp quyền.</p><div class="ij-err" style="background:var(--muted);border-color:var(--border)"><dl class="cd"><dt>Mã</dt><dd class="mono">FORBIDDEN</dd><dt>Mã trợ giúp</dt><dd class="mono">no_permission_documents_read</dd></dl></div></div>`)}
  ${cell('⑤ Tải thêm lỗi — giữ dữ liệu đã có', `<div style="padding:12px 16px;display:grid;gap:8px"><div class="ij-card" style="margin:0"><div class="t"><b>Thu hồi</b><span class="q">1 cái</span></div><div class="m">…6 bước đã tải vẫn hiện nguyên…</div></div><div class="ij-err"><b>Không tải thêm được</b><dl class="cd"><dt>Mã</dt><dd class="mono">NETWORK</dd><dt>Cách sửa</dt><dd>Kiểm kết nối rồi bấm Thử lại; dữ liệu đã tải không bị mất.</dd></dl><button class="ds-btn sm" style="justify-self:start">⟳ Thử lại tải thêm</button></div></div>`)}
  ${cell('⑥ Đã tải hết', `<div style="padding:12px 16px;display:grid;gap:8px"><div class="ij-more" style="border:0">Đã tải 6 / 6 · hết · <span class="mono">nextCursor = null</span></div><div style="font-size:13px;color:var(--muted-foreground);line-height:1.5">Hết = cổng không còn trang. Với tài khoản bị giới hạn chi nhánh, "hết" chỉ nói về phần <b>bạn được phép thấy</b> (xem j9).</div></div>`)}
  </div>`;

/* ---------- j8 loại + phiên bản + bản đồ ---------- */
const TRS = [['mua', 'new', 'ordered', null, 1, 1], ['nghiem_thu', 'ordered', 'accepted', 'source', 1, 1], ['ghi_tang', 'accepted', 'recognized', 'ledger', 1, 1], ['su_dung', 'recognized', 'in_use', 'source', 1, 1], ['dieu_chuyen', 'in_use', 'in_use', 'source', 1, 1], ['thu_hoi', 'in_use', 'recalled', 'source', 1, 1], ['thanh_ly', 'recalled', 'disposed', 'source', 1, 0]];
const OPT = [['ban_giao', 'in_use', 'in_use', 'source'], ['kiem_ke', 'in_use', 'in_use', 'source'], ['tai_su_dung', 'recalled', 'in_use', 'source'], ['sua_chua', 'recalled', 'in_repair', 'source'], ['xong_sua', 'in_repair', 'recalled', 'source'], ['ghi_giam', 'recalled', 'written_off', 'adjusts']];
const trRow = ([id, f, t, l, req, used], opt) => `<tr><td><span class="ij-k mono">${id}</span></td><td>${CAP[id] || '—'}</td><td class="ij-arrow">${sc(f)}<span class="a">→</span>${sc(t)}</td><td>${l ? `<span class="ij-k">${ROLE[l][0]} ${ROLE[l][1]}</span>` : '—'}</td><td>${opt ? '<span class="ds-tag">tuỳ chọn</span>' : '<span class="ds-tag p">bắt buộc</span>'}</td><td>${opt ? '<span style="color:var(--subtle-foreground)">loại này chưa bật</span>' : (used ? '<span class="ds-tag ok">đã đi</span>' : '<span class="ds-tag">chưa tới</span>')}</td></tr>`;
$('m8').innerHTML = `${crumb(IA, 'Hành trình › Loại và vòng đời')}${head(IA)}
  <div class="ij-top"><div class="ds-card ij-id"><div class="nm">Loại <span class="mono">${IA.tk}</span> <span class="ds-tag p">v2 — ghim</span></div>
    <div class="meta">Hồ sơ vàng <b>fixed_asset</b> (Tài sản cố định) · 7 chuyển bắt buộc · 6 chuyển tuỳ chọn (loại này <b>chưa bật</b>)</div>
    <div class="ij-rowflex"><span class="ij-k"><i>Mặt hàng gán loại lúc</i> 03/11/2026 · phiên bản 2</span><span class="ds-tag w">Loại đã có v3 — mặt hàng KHÔNG tự đổi (R-STD-UIF-8)</span></div>
    <span class="ij-miss"><em>chưa có</em> so sánh v2 → v3 (loại / năng lực / chuyển thêm hay bớt)</span></div>
   <div class="ds-card ij-cov"><b>Vì sao ghim phiên bản?</b><small>Chứng từ đã xác nhận phải đọc lại <b>đúng loại lúc đó</b>. Đổi loại hoặc nâng phiên bản không viết lại lịch sử. Mặt hàng chỉ đổi loại khi còn nháp.</small></div></div>
  <div class="ds-card ij-map"><h3>Bản đồ vòng đời đầy đủ <small>nhánh tuỳ chọn vẽ mờ — loại ${IA.tk} v2 chưa bật</small></h3>
   ${stateMap('fixed_asset', 'recalled', ['new', 'ordered', 'accepted', 'recognized', 'in_use', 'recalled'], { dates: DATES_A })}
   <div style="display:flex;gap:18px;margin-top:10px;font-size:13px;color:var(--subtle-foreground);flex-wrap:wrap"><span class="ij-k" style="opacity:.6">↳ từ Đã thu hồi: Sửa chữa → Đang sửa chữa → Đã thu hồi</span><span class="ij-k" style="opacity:.6">↳ từ Đã thu hồi: Tái sử dụng → Đang sử dụng</span><span class="ij-k" style="opacity:.6">± từ Đã thu hồi: Ghi giảm → Đã ghi giảm</span><span class="ij-k" style="opacity:.6">Bàn giao / Kiểm kê: Đang sử dụng → Đang sử dụng</span></div></div>
  <div class="ds-card" style="padding:4px 8px 8px"><table class="ij-t"><thead><tr><th>Mã chuyển</th><th>Tên bước (nhãn năng lực)</th><th>Chuyển trạng thái</th><th>Nối chứng từ trước</th><th>Loại</th><th>Mặt hàng này</th></tr></thead><tbody>${TRS.map((r) => trRow(r, false)).join('')}${OPT.map((r) => trRow([...r, 0, 0], true)).join('')}</tbody></table></div>`;

/* ---------- j9 phạm vi chi nhánh ---------- */
const A9 = A.filter((e) => !e.location || e.location === 'CN01');
$('m9').innerHTML = `${crumb(IA)}${head(IA)}
  <div class="ds-card" style="padding:12px 18px;border-left:4px solid var(--warning);display:grid;gap:4px"><b>Phạm vi của bạn: chi nhánh CN01</b><span style="font-size:14px;color:var(--muted-foreground)">Cổng của app chỉ trả các bước thuộc chi nhánh bạn được phân (<span class="mono">branchScope = ["CN01"]</span>). Lõi <b>không biết</b> có bao nhiêu bước bị ẩn — màn chỉ nói được: <b>danh sách này có thể thiếu</b>. Chuỗi trạng thái đứt (mũi tên đỏ dưới đây) là dấu hiệu.</span></div>
  <div class="ij-top">${idCard(IA)}${covCard(false, { n: A9.length })}</div>
  <div class="ij-sum">
    <div class="ds-card"><small>Số bước nhìn thấy</small><div class="v">${A9.length}<span class="n">trong phạm vi CN01</span></div></div>
    <div class="ds-card"><small>Khoảng thời gian</small><div class="v">03/11 → 12/11<span class="n">2026</span></div></div>
    <div class="ds-card" style="border:1.5px solid var(--warning)"><small>Trạng thái hiện tại</small><div class="v">${sc('in_use')}</div><span class="n" style="color:var(--warning);font-weight:600">⚠ có thể đã cũ: bạn chỉ thấy một phần bước</span></div>
    <div class="ds-card"><small>Nơi gần nhất</small><div class="v">CN01</div></div><div class="ds-card"><small>Người giữ gần nhất</small><div class="v">NV-014</div></div><div class="ds-card"><small>Đọc lúc</small><div class="v" style="font-size:15px">06/12/2026 21:04</div></div></div>
  <div class="ij-cols" style="grid-template-columns:1fr 460px"><section class="ds-card ij-tl">${filterBar({ count: 'Cũ → mới · 3 bước nhìn thấy' })}<div class="ij-list">
    ${stepCard(A[0], {})}
    <div class="ij-row"><div class="tm"></div><div class="rl"><i class="unk"></i></div><div class="ij-card" style="border-style:dashed;background:var(--muted)"><div class="t"><b style="color:var(--destructive)">⤵ Chuỗi trạng thái đứt</b></div><div class="m">Bước trước kết thúc ở ${sc('ordered')} nhưng bước sau bắt đầu từ ${sc('accepted')} — có thể còn bước ngoài phạm vi của bạn (hoặc chưa được ghi). <span class="ij-k mono">suy ở máy khách từ from / to</span></div></div></div>
    ${stepCard(A[2], {})}
    <div class="ij-row"><div class="tm"></div><div class="rl"><i class="unk"></i></div><div class="ij-card" style="border-style:dashed;background:var(--muted)"><div class="t"><b style="color:var(--destructive)">⤵ Chuỗi trạng thái đứt</b></div><div class="m">${sc('recognized')} → ${sc('in_use')} liền mạch, nhưng <b>không có bước nào sau 12/11</b> trong phạm vi bạn xem.</div></div></div>
    ${stepCard(A[3], { last: true })}</div><div class="ij-more">Đã tải 3 · hết <b>phần bạn được thấy</b></div></section>
   <aside class="ds-card" style="padding:14px 16px;display:grid;gap:10px;align-content:start"><b>Nguyên tắc hiển thị khi giới hạn phạm vi</b>
    <ol style="margin:0;padding-left:18px;font-size:13.5px;line-height:1.55;color:var(--muted-foreground)"><li>Không nói "mặt hàng chưa thanh lý / chưa thu hồi" — chỉ nói điều <b>nhìn thấy</b>.</li><li>Không hiện số bước bị ẩn (lõi không có số đó; đoán sẽ lộ thông tin).</li><li>Trạng thái hiện tại luôn kèm nhãn "suy từ bước cuối nhìn thấy".</li><li>Chuỗi chứng từ: nút ngoài phạm vi hiện <b>"Không xem được"</b> — không mã, không loại (Q-DD-4).</li><li>Người có quyền xem toàn bộ (<span class="mono">branchScope = null</span>) không thấy các cảnh báo này.</li></ol>
    <span class="ij-miss"><em>chưa có</em> cờ <span class="mono">partial</span> từ cổng ("tôi đã lọc theo chi nhánh") — hôm nay màn chỉ <i>suy</i> từ <span class="mono">branchScope</span> của phiên</span></aside></div>`;

/* ---------- j10 điện thoại ---------- */
const phTop = (t) => `<div class="tb"><span>‹</span><span>${t}</span><span style="margin-left:auto">⋯</span></div>`;
const phHead = () => `<div style="display:grid;gap:6px"><div style="font-size:12px;color:var(--muted-foreground)">Mặt hàng › ${IA.code}</div><div style="font-weight:800;font-size:17px">${IA.name}</div><div class="ij-rowflex"><span class="ds-tag ok">✓ Theo mặt hàng</span><span class="ds-tag p">${IA.tk} · v2</span></div></div>`;
const phSum = () => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><div class="ds-card" style="padding:8px 10px"><small style="font-size:11px;color:var(--muted-foreground)">Trạng thái hiện tại</small><div style="margin-top:2px">${sc('recalled')}</div></div><div class="ds-card" style="padding:8px 10px"><small style="font-size:11px;color:var(--muted-foreground)">Số bước</small><div style="font-weight:800;font-size:16px">6 <span style="font-size:11px;color:var(--subtle-foreground);font-weight:500">· 6 chứng từ</span></div></div></div>`;
const phChips = () => `<div class="ij-rowflex" style="overflow:hidden;flex-wrap:nowrap"><span class="ij-fi">Nhóm ▾</span><span class="ij-fi">Thời gian ▾</span><span class="ij-fi">⚙ Lọc</span><span class="ij-fi" style="min-width:44px">🔍</span></div>`;
const phone = (body, sheet) => `<div class="ij-ph">${phTop('Hành trình')}<div class="bd">${body}</div>${sheet || ''}</div>`;
$('m10').innerHTML = phone(`${phHead()}${phSum()}${phChips()}<div>${tlRows(A.slice(3), { sel: 2, last: true })}</div>`)
 + phone(`${phHead()}${phSum()}<div>${tlRows(A.slice(4), { sel: 1, last: true })}</div>`, `<div class="ij-sheet" style="top:150px;grid-template-rows:auto auto 1fr auto"><div class="grab"></div><div style="font-weight:800;font-size:15px">Chuỗi chứng từ <span class="ds-tag">8 nút</span></div><div class="ij-chain" style="padding:4px 0;overflow:hidden">${node('T', 'Thu hồi TS · TH-2026-0012', '02/12 · CN02', { c: 'cur', chip: st('hold', 'Hoàn tất') })}${edge('source', '')}${node('Đ', 'Điều chuyển · DC-2026-0033', '28/11 · CN01→CN02', { chip: st('hold', 'Hoàn tất') })}${edge('source', '')}${node('?', 'Không xem được', 'ngoài phạm vi', { c: 'hid' })}${edge('ledger', '')}${node('S', 'ledger.event:ketoan:GT-…', 'ở app open-ketoan', { c: 'ext', chip: '<span class="ds-tag w">App khác</span>' })}</div><button class="ds-btn" style="height:44px;justify-content:center">Đóng</button></div>`)
 + phone(`${phHead()}${phChips()}<div>${tlRows(A.slice(4), { last: true })}</div>`, `<div class="ij-sheet" style="align-content:start;gap:12px;padding-bottom:18px"><div class="grab"></div><div style="font-weight:800;font-size:15px">Tất cả bộ lọc <span class="ds-tag p">2 đang bật</span></div>
   <div class="ij-rowflex"><span class="ij-fi on" style="height:44px">Điều chuyển</span><span class="ij-fi on" style="height:44px">Thu hồi</span><span class="ij-fi" style="height:44px">Mua</span><span class="ij-fi" style="height:44px">Nhận</span></div>
   <div class="ij-fi" style="height:44px;justify-content:space-between">Thời gian <span>20/11 → 06/12 ▾</span></div><div class="ij-fi" style="height:44px;justify-content:space-between">Người giữ <span>NV-014 ▾</span></div><div class="ij-fi" style="height:44px;justify-content:space-between">Nơi <span>Tất cả ▾</span></div>
   <div class="ij-rowflex" style="margin-top:6px"><button class="ds-btn" style="height:44px;flex:1;justify-content:center">Đặt lại</button><button class="ds-btn pri" style="height:44px;flex:2;justify-content:center">Xem 2 bước</button></div></div>`);

/* ---------- j11 ký hiệu ---------- */
$('m11').innerHTML = `${crumb(IA, 'Ký hiệu và thành phần')}<div class="ij-head"><h1>Ký hiệu và thành phần</h1></div><div class="ij-lg">
  <div class="ds-card"><h3>Trạng thái vật lý / custody <span class="ds-tag">chữ + màu, không chỉ màu</span></h3><div class="ij-rowflex">${['new', 'ordered', 'accepted', 'received'].map(sc).join('')}</div><div class="ij-rowflex">${['recognized', 'in_use', 'in_stock'].map(sc).join('')}</div><div class="ij-rowflex">${['recalled', 'in_repair', 'returned_inspect'].map(sc).join('')}</div><div class="ij-rowflex">${['disposed', 'written_off', 'sold', 'returned_supplier'].map(sc).join('')}</div><p>Nhóm màu: <b>chờ</b> (vàng nhạt) · <b>đang giữ / sẵn dùng</b> (xanh dương) · <b>kết thúc</b> (xám đậm). Nhãn tiếng Việt do màn đặt; <span class="ij-miss"><em>chưa có</em> nhãn trạng thái trong hồ sơ vàng — đề xuất thêm <span class="mono">state_labels</span></span></p></div>
  <div class="ds-card"><h3>Vai liên kết tới chứng từ bước trước</h3><div class="ij-rowflex">${Object.entries(ROLE).map(([k, v]) => `<span class="ij-k">${v[0]} ${v[1]} <i class="mono">${k}</i></span>`).join('')}</div><p><b>↳ lập từ</b>: bước sau lập từ chứng từ bước trước · <b>↺ đảo</b>: đảo bước trước (khách trả, trả NCC) — chấm vàng · <b>± điều chỉnh</b>: chứng từ điều chỉnh · <b>▤ ghi sổ</b>: sinh sự việc kế toán. Vai <u>suy từ hồ sơ vàng</u>, không có trong mục API.</p></div>
  <div class="ds-card"><h3>Chấm trên dòng thời gian</h3><div style="display:grid;gap:10px;font-size:13.5px"><div style="display:flex;gap:10px;align-items:center"><span class="ij-row" style="display:block;width:22px"><span class="rl" style="display:flex"><i></i></span></span> Bước thường</div><div style="display:flex;gap:10px;align-items:center"><span class="ij-row" style="display:block;width:22px"><span class="rl" style="display:flex"><i class="rev"></i></span></span> Bước đảo (↺)</div><div style="display:flex;gap:10px;align-items:center"><span class="ij-row" style="display:block;width:22px"><span class="rl" style="display:flex"><i class="unk"></i></span></span> Bước lạ — <span class="mono">known = false</span>, hoặc chuỗi trạng thái đứt</div></div><p>Đỏ nét đứt luôn đi kèm <b>chữ</b> "Bước lạ" / "Chuỗi trạng thái đứt" và câu giải thích.</p></div>
  <div class="ds-card"><h3>Phạm vi dữ liệu (coverage)</h3><div class="ij-rowflex"><span class="ds-tag ok">✓ Theo mặt hàng</span><span class="ds-tag w">Chỉ theo chứng từ</span></div><p>Luôn hiện ở đầu màn. "Chỉ theo chứng từ" <b>không</b> được vẽ kèm dòng thời gian. Không dấu xanh tự khai: nhãn lấy từ <span class="mono">coverage</span> của máy chủ.</p></div>
  <div class="ds-card"><h3>Trường chưa có ở API</h3><div class="ij-rowflex"><span class="ij-miss"><em>chưa có</em> Người thực hiện</span><span class="ij-miss"><em>chưa có</em> stateVerified</span></div><p>Viền nét đứt + nhãn <b>chưa có</b>. Chỉ xuất hiện trong <b>mockup</b> và cột "đề xuất"; mã giao diện thật <u>không</u> vẽ trường chưa có. Nếu được chủ chốt, trường thành dữ liệu thật và ô nét đứt biến mất.</p></div>
  <div class="ds-card"><h3>Chip khoá (định danh bản ghi)</h3><div class="ij-rowflex">${kchip('Nơi', 'CN01')}${kchip('Lô', 'LOT-2610')}${kchip('Serial', 'SN-…00391')}${kchip('Người giữ', 'NV-014')}${kchip('Mã TS', 'TS-000051')}${kchip('Mục đích', 'su-dung')}</div><p>Chỉ hiện chip có giá trị. <b>Không bao giờ</b> có chip tiền / giá / tài khoản (khuôn <span class="mono">.strict()</span> của mục chặn từ nguồn).</p></div>
  <div class="ds-card"><h3>Bàn phím và trợ năng</h3><table class="ij-t"><tbody><tr><td><span class="ij-k mono">↑ ↓</span></td><td>Chọn bước trước / sau</td></tr><tr><td><span class="ij-k mono">Enter</span></td><td>Mở chi tiết bước</td></tr><tr><td><span class="ij-k mono">C</span></td><td>Mở chuỗi chứng từ của bước đang chọn</td></tr><tr><td><span class="ij-k mono">/</span></td><td>Tìm trong các mục đã tải</td></tr><tr><td><span class="ij-k mono">F</span></td><td>Tất cả bộ lọc</td></tr><tr><td><span class="ij-k mono">Esc</span></td><td>Đóng ngăn / sheet</td></tr></tbody></table><p>Vòng focus 3 px, thẻ bước focus được (<span class="mono">tabindex</span>); trạng thái tải dùng <span class="mono">aria-live="polite"</span>; không thông tin chỉ bằng màu.</p></div>
  <div class="ds-card"><h3>URL là nguồn vị trí (R-ROUTE)</h3><span class="ij-url" style="white-space:normal">#/mat-hang/&lt;item_id&gt;/hanh-trinh?nhom=…&amp;tu=…&amp;den=…&amp;giu=…&amp;chon=&lt;doc_ref&gt;&amp;chuoi=1</span><p>Mở bước = đẩy lịch sử (<span class="mono">chon</span>); đổi bộ lọc = thay thế. F5 hoặc mở liên kết ở thẻ mới đưa về đúng chỗ. <span class="mono">r</span> luôn là đường tương đối.</p></div>
  <div class="ds-card"><h3>Chỉ đọc — không có thao tác ghi</h3><p>Không nút Thêm / Sửa / Xoá, không hộp xác nhận gõ lại, không lớp cài đặt (R-SETTINGS-4L): màn này là <b>khung nhìn</b>. Tạo bước là việc của action nghiệp vụ của app (qua cổng ghi). Nút "Mở chứng từ" chuyển sang màn chứng từ của app.</p></div></div>`;
