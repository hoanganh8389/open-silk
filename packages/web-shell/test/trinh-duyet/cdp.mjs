// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:25 PM Võ Hoàng] VFER-024 (ADR-0025 D1, D2) — bộ điều khiển trình duyệt nhỏ: mở Edge / Chrome có sẵn, nói chuyện qua CDP bằng WebSocket của Node (0 phụ thuộc).
//   Thao tác thật (Input.dispatchKeyEvent / dispatchMouseEvent / insertText), đặt cỡ màn, chụp ảnh, đọc cây trợ năng. Chỉ những lệnh test dùng (R-PLAT-3).
//   Không có trình duyệt ⇒ timTrinhDuyet() trả null; người gọi báo SKIP, không bao giờ PASS. Chỉ dừng tiến trình trình duyệt do chính nó mở.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHO_MO_MS = 15_000;
const CHO_LENH_MS = 15_000;

/** Đường trình duyệt: BIZCITY_BROWSER > EDGE > chỗ cài thường gặp; không có ⇒ null. `BIZCITY_BROWSER=none` ⇒ coi như không có (thử nhánh SKIP). */
export function timTrinhDuyet(env = process.env) {
  if (env.BIZCITY_BROWSER === 'none') return null;
  const goi = [env.BIZCITY_BROWSER, env.EDGE,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return goi.find((p) => p && existsSync(p)) ?? null;
}

const ngu = (ms) => new Promise((r) => setTimeout(r, ms));

/** Một kết nối WebSocket tới trình duyệt; lệnh theo phiên (sessionId) để mỗi trang một kênh. */
class KetNoi {
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.cho = new Map(); this.nghe = new Set();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      if (m.id && this.cho.has(m.id)) {
        const { ok, loi, hen } = this.cho.get(m.id); this.cho.delete(m.id); clearTimeout(hen);
        if (m.error) loi(new Error(`CDP ${m.error.code}: ${m.error.message}`)); else ok(m.result);
      } else if (m.method) for (const f of this.nghe) f(m);
    });
  }

  gui(method, params = {}, sessionId) {
    const id = ++this.seq;
    return new Promise((ok, loi) => {
      const hen = setTimeout(() => { this.cho.delete(id); loi(new Error(`CDP quá ${CHO_LENH_MS} ms: ${method}`)); }, CHO_LENH_MS);
      this.cho.set(id, { ok, loi, hen });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
}

// mã phím Windows (windowsVirtualKeyCode) cho các phím test dùng; chữ thường đi insertText / ký tự in được
const PHIM = {
  Enter: [13, 'Enter', '\r'], Escape: [27, 'Escape'], Tab: [9, 'Tab'], Backspace: [8, 'Backspace'], Delete: [46, 'Delete'],
  ArrowDown: [40, 'ArrowDown'], ArrowUp: [38, 'ArrowUp'], ArrowLeft: [37, 'ArrowLeft'], ArrowRight: [39, 'ArrowRight'],
  Home: [36, 'Home'], End: [35, 'End'], PageUp: [33, 'PageUp'], PageDown: [34, 'PageDown'], ' ': [32, 'Space', ' '],
};
const BO_PHIM = { alt: 1, ctrl: 2, meta: 4, shift: 8 };

/** Một thẻ trang đã gắn phiên CDP. */
class Trang {
  constructor(kn, sessionId) { this.kn = kn; this.sid = sessionId; }

  gui(method, params) { return this.kn.gui(method, params, this.sid); }

  /** Chạy biểu thức trong trang (chờ Promise), trả giá trị JSON; lỗi trong trang ⇒ ném. */
  async eval(expr) {
    const r = await this.gui('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(`lỗi trong trang: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  }

  /** Chờ tới khi biểu thức đúng; quá hạn ⇒ ném kèm biểu thức. */
  async cho(expr, ms = 5000) {
    const het = Date.now() + ms;
    for (;;) {
      if (await this.eval(`!!(${expr})`)) return;
      if (Date.now() > het) throw new Error(`chờ quá ${ms} ms: ${expr}`);
      await ngu(25);
    }
  }

  /** Tâm của phần tử (toạ độ khung nhìn) sau khi cuộn tới; không thấy ⇒ ném. */
  async tam(sel) {
    const r = await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    if (!r) throw new Error(`không thấy phần tử: ${sel}`);
    return r;
  }

  async chuot(type, x, y, extra = {}) {
    await this.gui('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  }

  /** Bấm chuột thật vào tâm phần tử (move → press → release). */
  async bam(sel) {
    const { x, y } = await this.tam(sel);
    await this.gui('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
    await this.chuot('mousePressed', x, y); await this.chuot('mouseReleased', x, y);
  }

  /** Kéo chuột từ tâm phần tử thêm (dx, dy) điểm ảnh, qua vài bước. */
  async keo(sel, dx, dy, buoc = 5) {
    const { x, y } = await this.tam(sel);
    await this.gui('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
    await this.chuot('mousePressed', x, y);
    for (let i = 1; i <= buoc; i++) await this.chuot('mouseMoved', x + (dx * i) / buoc, y + (dy * i) / buoc);
    await this.chuot('mouseReleased', x + dx, y + dy);
  }

  /** Nhấn một phím thật (keyDown + keyUp); `mod` = { shift, ctrl, alt, meta }. */
  async phim(key, mod = {}) {
    const [vk, code, text] = PHIM[key] ?? [key.toUpperCase().charCodeAt(0), `Key${key.toUpperCase()}`, key];
    const modifiers = Object.entries(BO_PHIM).reduce((n, [k, v]) => n | (mod[k] ? v : 0), 0);
    const goc = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
    await this.gui('Input.dispatchKeyEvent', { type: text && !mod.ctrl && !mod.meta ? 'keyDown' : 'rawKeyDown', ...goc, ...(text && !mod.ctrl && !mod.meta ? { text, unmodifiedText: text } : {}) });
    await this.gui('Input.dispatchKeyEvent', { type: 'keyUp', ...goc });
  }

  /** Gõ chữ vào ô đang có tiêu điểm (như bộ gõ: sinh beforeinput / input thật). */
  async go(text) { await this.gui('Input.insertText', { text }); }

  /** Đặt cỡ khung nhìn (CSS px). */
  async coManHinh(width, height, mobile = false) {
    await this.gui('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  }

  /** Chụp PNG; `sel` ⇒ chỉ vùng của phần tử đó. */
  async chup(sel) {
    let clip;
    if (sel) {
      const b = await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: Math.ceil(r.width), height: Math.ceil(r.height) }; })()`);
      if (!b) throw new Error(`không thấy phần tử để chụp: ${sel}`);
      clip = { ...b, scale: 1 };
    }
    const r = await this.gui('Page.captureScreenshot', { format: 'png', ...(clip ? { clip, captureBeyondViewport: true } : {}) });
    return Buffer.from(r.data, 'base64');
  }

  /** Cây trợ năng đã gọn: [{ role, name, focused?, disabled?, checked?, expanded?, value? }], bỏ nút bị bỏ qua. */
  async cayTroNang() {
    const { nodes } = await this.gui('Accessibility.getFullAXTree');
    const val = (x) => x?.value;
    return nodes.filter((n) => !n.ignored).map((n) => {
      const props = Object.fromEntries((n.properties ?? []).map((p) => [p.name, val(p.value)]));
      return { role: val(n.role), name: val(n.name) ?? '', ...(props.focused ? { focused: true } : {}), ...(props.disabled ? { disabled: true } : {}),
        ...(props.checked !== undefined ? { checked: props.checked } : {}), ...(props.expanded !== undefined ? { expanded: props.expanded } : {}), ...(n.value ? { value: val(n.value) } : {}) };
    });
  }

  /** Bấm chuột thật tại toạ độ khung nhìn. */
  async bamXY(x, y) {
    await this.gui('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
    await this.chuot('mousePressed', x, y); await this.chuot('mouseReleased', x, y);
  }

  /**
   * Cầu nối cho kịch bản chạy trong trang: trang gọi `window.__that(JSON)` ({ id, lam: 'bam' | 'phim' | 'go', … }),
   * Node làm thao tác THẬT qua CDP rồi gọi `window.__cho[id](lỗi | null)`. Phải gọi trước khi mở trang.
   */
  async moCauNoi() {
    await this.gui('Runtime.addBinding', { name: '__that' });
    this.kn.nghe.add(async (m) => {
      if (m.sessionId !== this.sid || m.method !== 'Runtime.bindingCalled' || m.params.name !== '__that') return;
      const c = JSON.parse(m.params.payload);
      let loi = null;
      try {
        if (c.lam === 'bam') await this.bamXY(c.x, c.y);
        else if (c.lam === 'phim') await this.phim(c.key, c.mod ?? {});
        else if (c.lam === 'go') await this.go(c.text);
        else loi = `lệnh lạ: ${c.lam}`;
      } catch (e) { loi = String(e?.message ?? e); }
      try { await this.eval(`window.__cho[${Number(c.id)}](${JSON.stringify(loi)})`); } catch { /* nuot-loi: trang đã đóng / tải lại giữa chừng — kịch bản tự quá hạn và báo FAIL */ }
    });
  }

  /** Gắn tệp thật vào ô `<input type=file>`. */
  async ganTep(sel, files) {
    const { root } = await this.gui('DOM.getDocument', { depth: 0 });
    const { nodeId } = await this.gui('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
    if (!nodeId) throw new Error(`không thấy ô tệp: ${sel}`);
    await this.gui('DOM.setFileInputFiles', { nodeId, files });
  }

  /** Mở URL và chờ tải xong. */
  async mo(url) {
    const xong = new Promise((ok) => { const f = (m) => { if (m.sessionId === this.sid && m.method === 'Page.loadEventFired') { this.kn.nghe.delete(f); ok(); } }; this.kn.nghe.add(f); });
    await this.gui('Page.navigate', { url });
    await Promise.race([xong, ngu(CHO_MO_MS)]);
  }
}

/**
 * Mở trình duyệt không đầu với hồ sơ tạm. Trả { trangMoi, dong, duong } hoặc null khi không có trình duyệt.
 * Lỗi trong trang (console error / exception) gom vào `loiTrang` để test kiểm.
 */
export async function moTrinhDuyet({ duong = timTrinhDuyet(), width = 1280, height = 800 } = {}) {
  if (!duong) return null;
  const hoSo = mkdtempSync(path.join(tmpdir(), 'bz-tdu-'));
  const p = spawn(duong, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${hoSo}`, '--no-first-run', '--no-default-browser-check',
    '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--hide-scrollbars', '--mute-audio',
    '--force-color-profile=srgb', '--font-render-hinting=none', `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  const cong = path.join(hoSo, 'DevToolsActivePort');
  const het = Date.now() + CHO_MO_MS;
  while (!existsSync(cong) || readFileSync(cong, 'utf8').split('\n').length < 2) {
    if (Date.now() > het || p.exitCode !== null) { p.kill(); throw new Error(`không mở được trình duyệt qua CDP: ${duong}`); }
    await ngu(50);
  }
  const [port, duongWs] = readFileSync(cong, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${duongWs}`);
  await new Promise((ok, loi) => { ws.addEventListener('open', ok, { once: true }); ws.addEventListener('error', () => loi(new Error('không nối được WebSocket CDP')), { once: true }); });
  const kn = new KetNoi(ws);
  const loiTrang = [];
  kn.nghe.add((m) => {
    if (m.method === 'Runtime.exceptionThrown') loiTrang.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') loiTrang.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });

  async function trangMoi() {
    const { targetId } = await kn.gui('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await kn.gui('Target.attachToTarget', { targetId, flatten: true });
    const t = new Trang(kn, sessionId);
    await Promise.all([t.gui('Page.enable'), t.gui('Runtime.enable'), t.gui('DOM.enable'), t.gui('Accessibility.enable')]);
    await t.coManHinh(width, height);
    return t;
  }

  async function dong() {
    try { await kn.gui('Browser.close'); } catch { /* nuot-loi: trình duyệt đã tự đóng; vẫn dừng tiến trình bên dưới */ }
    ws.close();
    const den = Date.now() + 3000;
    while (p.exitCode === null && Date.now() < den) await ngu(50);
    if (p.exitCode === null) p.kill();
    for (let i = 0; i < 5; i++) {
      try { rmSync(hoSo, { recursive: true, force: true }); break; } catch { await ngu(200); } // nuot-loi: Windows còn giữ tệp hồ sơ vài trăm ms sau khi đóng
    }
  }
  return { trangMoi, dong, duong, loiTrang };
}
