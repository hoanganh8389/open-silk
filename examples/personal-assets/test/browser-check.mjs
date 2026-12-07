#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — drive a REAL browser (headless Edge / Chrome over the DevTools protocol, no extra dependency) through the user's flow.
/**
 *   node examples/personal-assets/test/browser-check.mjs http://127.0.0.1:8140/ --out <dir>     # mockup
 *   node examples/personal-assets/test/browser-check.mjs http://127.0.0.1:8141/ --out <dir>     # running app (adds: reload ⇒ record still there)
 *   EDGE=<path to msedge / chrome> to override the browser. No browser found ⇒ prints SKIP and exits 0 with "skipped": true (a SKIP is not a PASS).
 *
 * Steps: dashboard shows count + total → list shows rows → search → form rejects a decimal price with the field message → form creates an asset →
 * detail opens → (app mode) page reload still shows it. Screenshots of each step go to --out. Prints one JSON line with every step and its time.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { positionals, values: opt } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, name: { type: 'string' } } });
const base = (positionals[0] ?? 'http://127.0.0.1:8140/').replace(/\/?$/, '/');
const out = opt.out ?? mkdtempSync(path.join(tmpdir(), 'pa-browser-'));
mkdirSync(out, { recursive: true });
const browser = [process.env.EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
if (!browser) { console.log(JSON.stringify({ skipped: true, reason: 'no Edge / Chrome found (set EDGE=…)' })); process.exit(0); }

const profile = mkdtempSync(path.join(tmpdir(), 'pa-profile-'));
const proc = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1280,860', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
// [2026-12-07 07:15 PM Johnny Chu - Chu Hoàng Anh] DX-UI — Edge mới (11/2026) trên Windows không còn in "DevTools listening on" ra stderr ⇒ test đỏ "browser did not start in 20 s".
//   Nhận cổng từ dòng stderr HOẶC tệp <user-data-dir>/DevToolsActivePort (dòng 1 cổng, dòng 2 đường ws — cách Puppeteer / Playwright dùng), cái nào có trước.
const wsUrl = await new Promise((ok, no) => {
  let buf = ''; let done = false;
  const finish = (url) => { if (done) return; done = true; clearTimeout(t); clearInterval(poll); ok(url); };
  const t = setTimeout(() => { if (done) return; done = true; clearInterval(poll); no(new Error(`browser did not start in 20 s\n${buf.slice(-2000)}`)); }, 20000);
  proc.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) finish(m[1]); });
  const portFile = path.join(profile, 'DevToolsActivePort');
  const poll = setInterval(() => {
    let lines; try { lines = readFileSync(portFile, 'utf8').split(/\r?\n/); } catch { return; }
    if (/^\d+$/.test(lines[0] ?? '') && (lines[1] ?? '').startsWith('/')) finish(`ws://127.0.0.1:${lines[0]}${lines[1]}`);
  }, 100);
});
const port = new URL(wsUrl).port;
const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok) => ws.addEventListener('open', ok, { once: true }));
let nid = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const send = (method, params = {}) => new Promise((ok, no) => { const id = ++nid; wait.set(id, (d) => (d.error ? no(new Error(`${method}: ${d.error.message}`)) : ok(d.result))); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'page error'); return r.result.value; };
const until = async (expr, what, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = await js(expr).catch(() => null); if (v) return v; if (Date.now() > end) throw new Error(`timeout waiting for ${what}`); await new Promise((r) => setTimeout(r, 100)); } };
const shot = async (name) => { const { data } = await send('Page.captureScreenshot', { format: 'png' }); const f = path.join(out, `${name}.png`); writeFileSync(f, Buffer.from(data, 'base64')); return f; };
const go = (hash) => js(`location.href = ${JSON.stringify(base + hash)}; true`);
// React inputs: set through the native setter, then fire the event React listens to
const fill = (field, value) => js(`(() => { const el = document.getElementById('bz-f-${field}'); if (!el) throw new Error('no field ${field}');
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return true; })()`);
const click = (text) => js(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) throw new Error('no button ${text}'); b.click(); return true; })()`);
const text = () => js('document.body.innerText');

const steps = []; const t0 = performance.now();
const step = async (name, fn) => { const s = performance.now(); try { const detail = await fn(); steps.push({ name, ok: true, ms: Math.round(performance.now() - s), ...(detail ? { detail } : {}) }); } catch (e) { steps.push({ name, ok: false, ms: Math.round(performance.now() - s), error: e.message, screenshot: await shot(`fail-${name}`).catch(() => null) }); throw e; } };
const newName = opt.name ?? `Máy lọc không khí ${Date.now().toString(36)}`;
let mode = 'unknown';
try {
  await send('Page.enable'); await send('Runtime.enable');
  await step('open-dashboard', async () => {
    await send('Page.navigate', { url: `${base}#/tong-quan` });
    await until(`document.body.innerText.includes('Tổng giá mua') && /\\d[\\d.]* ₫/.test(document.body.innerText)`, 'dashboard total');
    mode = await js(`document.querySelector('meta[name="pa-mode"]').content`);
    const t = await text(); return { mode, banner: t.split('\n')[0].slice(0, 60), total: /([\d.]+) ₫/.exec(t)?.[1], screenshot: await shot('1-dashboard') };
  });
  await step('list-rows', async () => { await go('#/personal.asset/list'); const n = await until(`document.querySelectorAll('tbody tr').length`, 'list rows'); return { rows: n, screenshot: await shot('2-list') }; });
  await step('search', async () => { await go('#/personal.asset/list?q=xe'); await until(`[...document.querySelectorAll('tbody tr')].length === 1 && document.querySelector('tbody').innerText.includes('Xe máy')`, 'one search hit'); return { q: 'xe', rows: 1 }; });
  // [2026-12-04 10:47 AM Johnny Chu - Chu Hoàng Anh] DX-UI — L-150: rời tìm kiếm (URL không còn q) ⇒ ô tìm phải trống, không giữ chữ cũ
  await step('search-box-follows-url', async () => {
    // as a person does it: type in the box, press Enter (URL gets q=…), then leave via the menu / a link without q
    await go('#/personal.asset/list'); await until(`[...document.querySelectorAll('tbody tr')].length > 1`, 'unfiltered list');
    await js(`(() => { const el = document.querySelector('.bz-search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'xe');
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; })()`);
    await until(`location.hash.includes('q=xe') && [...document.querySelectorAll('tbody tr')].length === 1`, 'typed search applied');
    await go('#/personal.asset/list'); await until(`[...document.querySelectorAll('tbody tr')].length > 1`, 'unfiltered list again');
    const v = await js(`document.querySelector('.bz-search').value`);
    if (v !== '') throw new Error(`search box still shows "${v}" after the filter was removed`);
    return { value: v };
  });
  // [2026-12-04 02:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-3 / Q-DT-4 — dòng tổng = tổng các ô đang thấy (khi đã tải hết), sắp hai cột bằng Shift + bấm
  await step('totals-and-multisort', async () => {
    await go('#/personal.asset/list'); await until(`!!document.querySelector('tfoot .bz-sum-row')`, 'totals row');
    await until(`!document.querySelector('.bz-more')`, 'all rows loaded', 3000).catch(() => { throw new Error('more than one page: cannot compare the total with visible cells'); });
    const tot = await js(`(() => { const i = [...document.querySelectorAll('thead th')].findIndex((th) => th.textContent.includes('Giá mua')); const num = (s) => Number(String(s).replace(/[^0-9]/g, '') || 0);
      const cells = [...document.querySelectorAll('tbody tr')].map((tr) => num(tr.children[i].textContent)); return { shown: num(document.querySelector('tfoot tr').children[i].textContent), sum: cells.reduce((a, b) => a + b, 0), rows: cells.length, label: document.querySelector('tfoot tr').children[0].textContent }; })()`);
    if (tot.shown !== tot.sum || tot.shown === 0) throw new Error(`total row ${tot.shown} ≠ sum of visible cells ${tot.sum}`);
    const clickTh = (label, shift) => js(`(() => { const b = [...document.querySelectorAll('thead th button')].find((x) => x.textContent.startsWith(${JSON.stringify(label)})); b.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: ${shift} })); return true; })()`);
    await clickTh('Nhóm tài sản', false); await until(`decodeURIComponent(location.hash).includes('sort=category')`, 'sorted by group');
    // the real server reloads the table (loading state, no header) — wait until it is back before the second click
    await until(`[...document.querySelectorAll('thead th button')].some((b) => b.textContent.startsWith('Ngày mua')) && document.querySelectorAll('tbody tr').length > 1`, 'table back after sorting');
    await clickTh('Ngày mua', true); await until(`/sort=category,purchased_on/.test(decodeURIComponent(location.hash))`, 'second sort key added');
    await until(`[...document.querySelectorAll('thead th')].some((th) => /↑2/.test(th.textContent))`, 'sort order shown');
    const ok = await js(`(() => { const rows = [...document.querySelectorAll('tbody tr')].map((tr) => [tr.children[1].textContent, tr.children[2].textContent.split('/').reverse().join('')]);
      for (let k = 1; k < rows.length; k++) if (rows[k][0] === rows[k - 1][0] && rows[k][1] < rows[k - 1][1]) return false; return true; })()`);
    if (!ok) throw new Error('within one group the dates are not ascending');
    return { total: tot, sortHash: decodeURIComponent(await js('location.hash')), screenshot: await shot('11-totals-sort') };
  });
  // [2026-12-04 12:11 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 — chủ: "nhấn Thêm lọc vẫn bị đẩy xuống" ⇒ mọi sheet là lớp phủ: bảng không dịch, panel cố định bên phải, Esc / bấm nền đóng
  await step('sheets-are-overlays', async () => {
    await go('#/personal.asset/list'); await until(`[...document.querySelectorAll('tbody tr')].length > 1`, 'list');
    const tableTop = () => js(`Math.round(document.querySelector('table').getBoundingClientRect().top)`);
    const before = await tableTop();
    await js(`(() => { [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Thêm lọc')).click(); return true; })()`);
    await until(`!!document.querySelector('.bz-sheet-overlay .bz-flt')`, 'filter sheet');
    const f = await js(`(() => { const o = document.querySelector('.bz-sheet-overlay'), s = o.querySelector('.bz-sheet').getBoundingClientRect(); return { pos: getComputedStyle(o).position, right: Math.round(innerWidth - s.right), top: Math.round(s.top), focus: document.activeElement?.tagName }; })()`);
    const after = await tableTop();
    if (after !== before) throw new Error(`table moved ${before} → ${after}px when the filter opened`);
    if (f.pos !== 'fixed' || f.right > 1 || f.top > 1) throw new Error(`filter is not a fixed right-hand sheet: ${JSON.stringify(f)}`);
    const shotFilter = await shot('9-filter-sheet');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(`!document.querySelector('.bz-sheet-overlay')`, 'Esc closes the filter sheet');
    await click('+ Thêm tài sản');
    await until(`!!document.querySelector('.bz-sheet-overlay #bz-f-name') && document.querySelectorAll('tbody tr').length > 1`, 'form sheet over the list');
    const shotForm = await shot('10-form-sheet');
    await js(`(() => { const o = document.querySelector('.bz-sheet-overlay'); o.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; })()`);
    await until(`!document.querySelector('.bz-sheet-overlay') && !location.hash.includes('/form')`, 'backdrop click closes the form');
    return { tableTop: before, filter: f, screenshots: [shotFilter, shotForm] };
  });
  await step('form-rejects-decimal-price', async () => {
    await go('#/personal.asset/form'); await until(`!!document.getElementById('bz-f-name')`, 'form');
    await fill('name', 'Thử giá lẻ'); await fill('category', 'other'); await fill('purchased_on', '2026-12-01'); await fill('purchase_price', '1.5');
    await click('Thêm tài sản');
    const msg = await until(`document.querySelector('.bz-invalid .bz-field-error')?.textContent`, 'field error');
    return { message: msg, screenshot: await shot('3-form-error') };
  });
  await step('form-creates-asset', async () => {
    await fill('name', newName); await fill('purchase_price', '3990000');
    await click('Thêm tài sản');
    await until(`!document.getElementById('bz-f-name') && document.body.innerText.includes(${JSON.stringify(newName)})`, 'saved asset visible');
    return { name: newName, hash: await js('location.hash'), screenshot: await shot('4-saved') };
  });
  if (mode === 'app') await step('reload-keeps-record', async () => {
    await go(`#/personal.asset/list?q=${encodeURIComponent(newName)}`); await send('Page.reload', { ignoreCache: true });
    await until(`document.querySelector('tbody')?.innerText.includes(${JSON.stringify(newName)})`, 'record after reload');
    return { screenshot: await shot('5-after-reload') };
  });
  // [2026-12-04 06:09 PM Johnny Chu - Chu Hoàng Anh] DX-UI-DETAIL — chủ báo "View framework có vẻ chưa chuẩn hoá" (khối Hoạt động): thẻ có viền, ô ghi chú có viền,
  //   dòng thời gian không đánh số, tên người (không "user:1"), giờ địa phương dd/mm/yyyy HH:mm, gửi ghi chú ⇒ hiện ngay, ô trống lại.
  if (mode === 'app') await step('detail-activities', async () => {
    await go(`#/personal.asset/list?q=${encodeURIComponent(newName)}`);
    await until(`document.querySelector('tbody')?.innerText.includes(${JSON.stringify(newName)})`, 'row');
    await js(`[...document.querySelectorAll('tbody tr')].find((r) => r.innerText.includes(${JSON.stringify(newName)})).click(); true`);
    await until(`document.querySelectorAll('.bz-activities .bz-act').length`, 'activities');
    const look = () => js(`(() => { const a = document.querySelector('.bz-activities'); const ta = a.querySelector('textarea'); const cs = (el) => getComputedStyle(el);
      return { card: cs(a).borderTopStyle, cardBg: cs(a).backgroundColor, textareaBorder: ta ? cs(ta).borderTopWidth + ' ' + cs(ta).borderTopStyle : null, numbered: !!a.querySelector('ol'),
        sendPrimary: ta ? a.querySelector('.bz-note button[type=submit]').classList.contains('bz-primary') : null,
        metas: [...a.querySelectorAll('.bz-act .bz-meta')].map((m) => m.innerText.trim()), lines: [...a.querySelectorAll('.bz-act-line')].map((m) => m.innerText.trim()) }; })()`);
    const g = await look();
    if (g.card !== 'solid') throw new Error(`activities block has no card border: ${JSON.stringify(g)}`);
    if (g.numbered) throw new Error('activities still a numbered list');
    if (g.textareaBorder !== '1px solid') throw new Error(`note box unstyled: ${g.textareaBorder}`);
    if (!g.sendPrimary) throw new Error('send button is not the primary button');
    for (const m of g.metas) {
      if (/user:\d/.test(m)) throw new Error(`raw actor id shown: ${m}`);
      if (!/\d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}$/.test(m)) throw new Error(`time not in local dd/mm/yyyy HH:mm: ${m}`);
    }
    const body = `Ghi chú thử ${Date.now()}`;
    await js(`(() => { const ta = document.querySelector('.bz-activities textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(ta, ${JSON.stringify(body)}); ta.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await click('Gửi');
    await until(`document.querySelector('.bz-activities .bz-act-line')?.innerText.includes(${JSON.stringify(body)}) && document.querySelector('.bz-activities textarea').value === ''`, 'note shown first, box cleared');
    return { ...g, screenshot: await shot('5b-detail-activities') };
  });
  // [2026-12-04 10:47 AM Johnny Chu - Chu Hoàng Anh] DX-UI — những gì chủ báo trên màn thật: menu dọc, hover rõ, nút chính không nhạt khi rê chuột, chân trang góc dưới phải, xuất tải được tệp
  const hover = async (sel) => {
    const r = await js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
    await new Promise((ok) => setTimeout(ok, 150));
  };
  // WCAG contrast of an element's text against its own background, plus the resolved colours
  const colours = (sel) => js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const cs = getComputedStyle(el);
    const rgb = (s) => (s.match(/[\\d.]+/g) || []).slice(0, 3).map(Number); const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const resolve = (name) => { const t = document.createElement('i'); t.style.color = 'var(' + name + ')'; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); return c; };
    const fg = rgb(cs.color), bg = rgb(cs.backgroundColor); const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    return { color: cs.color, background: cs.backgroundColor, contrast: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100, primary: resolve('--primary'), primaryHover: resolve('--primary-hover'), sidebar: resolve('--sidebar') }; })()`);
  await step('layout-sidebar-footer', async () => {
    await go('#/personal.asset/list'); await until(`document.querySelectorAll('tbody tr').length`, 'list rows');
    const g = await js(`(() => { const xs = [...document.querySelectorAll('.vd-nav a')].map((a) => Math.round(a.getBoundingClientRect().x)); const el = document.querySelector('footer.bz-footer small'); const f = el?.getBoundingClientRect();
      return { navX: xs, ...(f ? { footerRight: Math.round(innerWidth - f.right), footerBottom: Math.round(document.documentElement.scrollHeight - f.bottom), footerText: document.querySelector('footer.bz-footer').innerText.trim() } : {}) }; })()`);
    if (new Set(g.navX).size !== 1) throw new Error(`menu items not stacked vertically: x = ${g.navX.join(', ')}`);
    // the version footer is part of the running app (the mockup has no core.meta.about)
    if (mode === 'app' && g.footerRight === undefined) throw new Error('no version footer in the running app');
    if (g.footerRight !== undefined && (g.footerRight > 40 || g.footerBottom > 24)) throw new Error(`footer not at the bottom right: ${g.footerRight}px from the right, ${g.footerBottom}px from the bottom`);
    return { ...g, screenshot: await shot('6-layout') };
  });
  await step('hover-visible', async () => {
    await hover('.vd-nav a:not(.vd-on)');
    const nav = await colours('.vd-nav a:not(.vd-on)');
    // [2026-12-04 05:36 PM Johnny Chu - Chu Hoàng Anh] UX-0.3 — hover khác nền menu THẬT (đọc từ .vd-nav), chữ thuộc họ màu chính (theo open-ketoan: primary-hover)
    const navBg = await js(`getComputedStyle(document.querySelector('.vd-nav')).backgroundColor`);
    if (nav.background === navBg || ![nav.primary, nav.primaryHover].includes(nav.color)) throw new Error(`menu hover barely visible: ${JSON.stringify({ ...nav, navBg })}`);
    const navShot = await shot('7-hover-menu');
    await hover('.bz-list .bz-primary');
    const btn = await colours('.bz-list .bz-primary');
    if (btn.background !== btn.primaryHover || btn.contrast < 4.5) throw new Error(`primary button on hover: ${JSON.stringify(btn)} (needs --primary-hover and contrast ≥ 4.5)`);
    return { menu: { background: nav.background, color: nav.color }, primaryButton: { background: btn.background, contrast: btn.contrast }, screenshots: [navShot, await shot('8-hover-primary')] };
  });
  if (mode === 'app') await step('export-downloads', async () => {
    const dl = path.join(out, 'downloads'); mkdirSync(dl, { recursive: true });
    await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
    const got = {};
    for (const f of ['CSV', 'XLSX']) {
      await click(`Xuất ${f}`);
      const ext = f.toLowerCase();
      const end = Date.now() + 10000;
      for (;;) { const hit = readdirSync(dl).find((x) => x.endsWith(`.${ext}`)); if (hit && statSync(path.join(dl, hit)).size > 0) { got[ext] = { file: hit, bytes: statSync(path.join(dl, hit)).size, head: readFileSync(path.join(dl, hit)).subarray(0, 2).toString('latin1') }; break; } if (Date.now() > end) throw new Error(`no .${ext} downloaded`); await new Promise((r) => setTimeout(r, 150)); }
    }
    if (got.xlsx.head !== 'PK') throw new Error('xlsx is not a zip file');
    return got;
  });
  console.log(JSON.stringify({ ok: true, base, mode, browser: path.basename(browser), totalMs: Math.round(performance.now() - t0), steps, out }));
} catch (e) {
  console.log(JSON.stringify({ ok: false, base, mode, error: e.message, steps, out }));
  process.exitCode = 1;
} finally {
  ws.close(); proc.kill();
  await new Promise((r) => setTimeout(r, 300));
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold files; temp dir */ }
}
