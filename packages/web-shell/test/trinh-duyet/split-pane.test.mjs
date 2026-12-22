// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:42 PM Võ Hoàng] VFER-024 (ADR-0025 D1) — SplitPane bằng chuột và phím thật: kéo thanh chia, phím mũi tên / Shift / Home / End, nhớ cỡ theo máy, nhấp đúp về cỡ đầu, màn hẹp xếp chồng.
// [2026-12-22 05:17 PM Võ Hoàng] VFER-024 — ca nhấp chuột rồi phím mũi tên thành ca thật sau khi sửa thanh chia nhận tiêu điểm khi nhấn chuột (đóng góp)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chuanBi, VE } from './bo-thu.mjs';

const KICH_BAN = `${VE}
import { SplitPane, QuickViewStyles } from '/dist/quick-view.js';
import { UiKitStyles } from '/dist/ui-kit.js';
const huong = new URLSearchParams(location.search).get('huong') || 'vertical';
if (new URLSearchParams(location.search).get('xoa') !== '0') localStorage.clear();
ve(h('div', null, h(UiKitStyles, {}), h(QuickViewStyles),
  h('div', { id: 'khung', style: { height: '400px', width: '600px' } },
    h(SplitPane, { storageKey: 'thu', initial: 60, min: 20, max: 85, direction: huong }, [h('div', { key: 1, id: 'tren' }, 'Danh sách'), h('div', { key: 2, id: 'duoi' }, 'Xem nhanh')]))));`;

const mt = await chuanBi(import.meta.url, { chia: KICH_BAN });

if (mt) {
  const gia = (t) => t.eval('Number(document.querySelector("[role=separator]").getAttribute("aria-valuenow"))');
  // tới thanh chia bằng Tab thật (người dùng bàn phím)
  const toiThanh = async (t) => { for (let i = 0; i < 5 && !(await t.eval('document.activeElement?.getAttribute("role") === "separator"')); i++) await t.phim('Tab'); };
  const caoTren = (t) => t.eval('Math.round(document.getElementById("tren").parentElement.getBoundingClientRect().height)');

  test('phím thật trên thanh chia: ↓ +4, Shift+↑ −10, Home / End dừng ở min / max, nhớ cỡ theo máy', async () => {
    const t = await mt.mo('chia');
    await toiThanh(t);
    assert.equal(await gia(t), 60);
    await t.phim('ArrowDown');
    assert.equal(await gia(t), 64);
    await t.phim('ArrowUp', { shift: true });
    assert.equal(await gia(t), 54);
    await t.phim('Home');
    assert.equal(await gia(t), 20);
    await t.phim('End');
    assert.equal(await gia(t), 85);
    assert.equal(await t.eval('localStorage.getItem("bizcity.split.thu")'), '85');
  });

  test('kéo chuột thật thanh chia xuống 80px: khung trên cao thêm, cỡ được nhớ; nhấp đúp về cỡ đầu', async () => {
    const t = await mt.mo('chia');
    const truoc = await caoTren(t);
    await t.keo('[role=separator]', 0, 80);
    await t.cho('Number(document.querySelector("[role=separator]").getAttribute("aria-valuenow")) > 60');
    const sau = await caoTren(t);
    assert.ok(sau - truoc > 60 && sau - truoc < 100, `khung trên đổi ${truoc} → ${sau}`);
    const nho = Number(await t.eval('localStorage.getItem("bizcity.split.thu")'));
    assert.ok(nho > 75 && nho <= 85, `cỡ nhớ ${nho}`);
    const { x, y } = await t.tam('[role=separator]');
    await t.gui('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await t.gui('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    await t.gui('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 2 });
    await t.gui('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 2 });
    await t.cho('document.querySelector("[role=separator]").getAttribute("aria-valuenow") === "60"');
  });

  test('chia ngang: ← → đổi cỡ; trợ năng: separator có tên, hướng, giá trị', async () => {
    const t = await mt.mo('chia');
    await t.mo(`${(await t.eval('location.origin'))}/t/chia?huong=horizontal`);
    await t.cho('window.__san === true');
    await toiThanh(t);
    await t.phim('ArrowRight');
    assert.equal(await gia(t), 64);
    await t.phim('ArrowDown');
    assert.equal(await gia(t), 64, 'chia ngang: ↓ không đổi cỡ');
    const cay = await t.cayTroNang();
    const sep = cay.find((n) => n.role === 'separator');
    assert.ok(sep, JSON.stringify(cay.map((n) => n.role)));
    assert.equal(sep.name, 'Đổi kích thước khung');
    assert.equal(sep.focused, true);
  });

  // phát hiện khi chạy chuột thật (22/12): onPointerDown gọi preventDefault ⇒ nhấp vào thanh chia không đưa tiêu điểm vào thanh, phím mũi tên sau đó không có tác dụng. Đã sửa: thanh tự nhận tiêu điểm khi nhấn chuột.
  test('nhấp chuột vào thanh chia rồi dùng phím mũi tên', async () => {
    const t = await mt.mo('chia');
    await t.bam('[role=separator]');
    assert.equal(await t.eval('document.activeElement?.getAttribute("role")'), 'separator', 'nhấp chuột đưa tiêu điểm vào thanh chia');
    await t.phim('ArrowDown');
    assert.equal(await gia(t), 64);
  });

  test('màn hẹp (≤ 640px): hai khung xếp chồng, thanh chia ẩn', async () => {
    const t = await mt.mo('chia');
    await t.coManHinh(390, 800, true);
    assert.equal(await t.eval('getComputedStyle(document.querySelector("[role=separator]")).display'), 'none');
    assert.equal(await t.eval('getComputedStyle(document.querySelector(".bz-split")).display'), 'flex');
    assert.deepEqual(mt.loiTrang, []);
  });
}
