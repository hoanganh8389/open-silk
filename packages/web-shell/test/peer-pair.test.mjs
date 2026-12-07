// [2026-12-01 10:01 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 / k2b — đối chiếu khoá kết nối bằng mã 4 số: câu kết quả, vẽ hai phía,
//   và chạy thật qua HTTP (action-client ⇒ Fastify ⇒ authPlugin ⇒ mountActions(PAIR_CHECK_ACTIONS)) với khoá dán thật ở hai chiều.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_doi_chieu_khoa');
const P = await import('../dist/peer-pair.js');
const r = (el) => renderToStaticMarkup(el);
const KEYS = [{ keyId: 'k-moi', direction: 'gui', fingerprint: '7F2A 91C0 4E13 B8D2', checkCode: '0257' }, { keyId: 'k-cu', direction: 'nhan', fingerprint: '03BE 11AF 0000 1111', checkCode: '9031' }];

test('pairResultLine: khớp ⇒ nói khoá nào + vân tay; không khớp ⇒ dán lại; chưa có khoá ⇒ dán khoá trước', () => {
  const ks = KEYS.map(({ checkCode: _c, ...k }) => k);
  const ok = P.pairResultLine({ match: true, keyId: 'k-moi', keys: ks });
  assert.deepEqual([ok.tone, ok.title], ['ok', 'Khớp — khoá k-moi đã dán đúng']); assert.match(ok.detail, /khoá gửi đi[^]*7F2A 91C0/);
  assert.match(P.pairResultLine({ match: false, keyId: null, keys: ks }).detail, /dán lại khoá/);
  assert.match(P.pairResultLine({ match: false, keyId: null, keys: [] }).title, /Chưa có khoá/);
});

test('vẽ: bên đọc hiện mã to cho từng khoá (gửi / nhận) + vân tay, không hạn, không "Cấp mã mới"; bên gõ có 4 ô + nút Đối chiếu', () => {
  const doc = r(h(P.PairCodeCard, { peer: 'hrm-tiem-banh-a', peerLabel: 'Open HRM', call: async () => ({}), initial: KEYS }));
  assert.match(doc, /aria-label="Mã đối chiếu · khoá gửi đi \(bản cài này ký\) · k-moi: 0 2 5 7"/);
  assert.match(doc, /aria-label="Mã đối chiếu · khoá nhận về \(bên kia ký\) · k-cu: 9 0 3 1"/);
  assert.match(doc, /Vân tay 7F2A 91C0 4E13 B8D2/);
  assert.ok(!/Hết hạn|Cấp mã mới/.test(doc), 'mã đối chiếu không có hạn, không cấp lại');
  assert.match(r(h(P.PairCodeCard, { peer: 'x', call: async () => ({}), initial: [] })), /Chưa có khoá kết nối/);
  const go = r(h(P.PairCheckCard, { peer: 'oc-cake', peerLabel: 'Open Cake', call: async () => ({}), initialResult: { match: false, keyId: null, keys: [] } }));
  assert.equal((go.match(/inputMode="numeric"/g) ?? []).length, 4);
  assert.match(go, /<button[^>]*disabled=""[^>]*>Đối chiếu<\/button>/);
  assert.match(go, /role="alert"><b>Chưa có khoá nào để đối chiếu/);
  assert.ok(!/["']/.test(P.PEER_PAIR_CSS) && !/#[0-9a-fA-F]{3,8}\b/.test(P.PEER_PAIR_CSS));
});

const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { PAIR_CHECK_ACTIONS } = await import('../../platform/dist/core/pair-check-actions.js');
  return buildViDuApp({ extraActions: [...PAIR_CHECK_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP: bên đọc lấy mã (pair-code) ⇒ bên gõ gõ đúng mã ⇒ khớp; sai mã ⇒ không khớp; bản cài lạ ⇒ chưa có khoá', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const { configureInstance } = await import('../../platform/dist/core/instance.js');
  const S = await import('../../platform/dist/core/sync-inbound.js');
  const PD = await import('../../platform/dist/core/peer-delivery.js');
  configureInstance('oc-cake');
  S.registerPeerSource({ instance: 'oc-hrm', on: ['hrm.nhan-vien.da-tao'], keys: async () => ({ active: { 'k-nhan': 'bi-mat-nhan-ve-dan-dung' } }) });
  PD.registerPeer({ instance: 'oc-hrm', url: 'http://127.0.0.1:9/api/v1/sync/inbound', on: ['cake.don.da-tao'], key: async () => ({ keyId: 'k-gui', secret: 'bi-mat-gui-di-dan-dung' }) });
  const app = built.app;
  const fetchVia = async (u, init = {}) => { const x = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body }); return { status: x.statusCode, ok: x.statusCode < 400, json: async () => x.json() }; };
  const call = createHttpCall(built.routes, { fetch: fetchVia, headers: () => ({ 'x-api-key': built.key }) });

  const { keys } = await call('core.sync.pair-code', { peer: 'oc-hrm' });
  assert.deepEqual(keys.map((k) => [k.keyId, k.direction]).sort(), [['k-gui', 'gui'], ['k-nhan', 'nhan']]);
  for (const k of keys) assert.match(k.checkCode, /^[0-9]{4}$/);
  const dung = await call('core.sync.pair-check', { peer: 'oc-hrm', code: keys.find((k) => k.direction === 'gui').checkCode });
  assert.equal(P.pairResultLine(dung).title, 'Khớp — khoá k-gui đã dán đúng');
  assert.ok(!('checkCode' in dung.keys[0]), 'bên gõ không nhận lại mã');
  const sai = String((Number(keys[0].checkCode) + 1) % 10000).padStart(4, '0');
  const ketQua = await call('core.sync.pair-check', { peer: 'oc-hrm', code: keys.some((k) => k.checkCode === sai) ? '9999' : sai });
  assert.equal(ketQua.match, false);
  assert.equal(P.pairResultLine(await call('core.sync.pair-check', { peer: 'la-chua-noi', code: '1234' })).title, 'Chưa có khoá nào để đối chiếu');
});
