// [2026-12-10 12:04 AM Johnny Chu - Chu Hoàng Anh] S003-9 — "Việc của tôi" ở app mẫu: core.task.* qua HTTP thật, MyTasks (quá hạn lên đầu, nút Xong), refTarget mở bản ghi.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';
import { refTarget } from '../dist/notify-bell.js';
import { MyTasks } from '../dist/components.js';
import { SCREEN_CSS } from '../dist/screen-css.js';

const url = await csdlMoi('oc_t_viec_cua_toi');
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

test('refTarget: ref của lõi và refLink ⇒ { entity, id }; dạng khác ⇒ null', () => {
  assert.deepEqual(refTarget('vidu.tai-san:12'), { entity: 'vidu.tai-san', id: '12' });
  assert.deepEqual(refTarget('/app/vidu/tai-san/12'), { entity: 'vidu.tai-san', id: '12' });
  assert.deepEqual(refTarget('/app/golden/nhom-khach/7'), { entity: 'golden.nhom-khach', id: '7' });
  for (const x of ['/imports/3', 'vidu:12', 'tai-san:12', '/app/vidu/12', '/app/vidu/tai-san/12/x', 'vidu.tai-san:', 'vidu.tai-san:1 2', 'x vidu.tai-san:12', '/x/app/vidu/tai-san/12', 'javascript:alert(1)', '', null, undefined])
    assert.equal(refTarget(x), null, String(x));
});

test('MyTasks: tiêu đề, quá hạn có lớp riêng, nút Xong là Btn; CSS dùng token', () => {
  const tasks = [
    { id: '1', ref: 'vidu.tai-san:5', title: 'Việc quá hạn', assignee: '1', due: '2020-01-01', status: 'open', createdBy: 'user:1', overdue: true },
    { id: '2', ref: 'vidu.tai-san:6', title: 'Việc không hạn', assignee: '1', due: null, status: 'open', createdBy: 'user:1', overdue: false },
  ];
  const s = html(h(MyTasks, { call: async () => ({}), initial: tasks }));
  assert.match(s, /<h1>Việc của tôi<\/h1>/);
  assert.equal((s.match(/class="bz-task bz-overdue"/g) ?? []).length, 1);
  assert.equal((s.match(/class="bz-task"/g) ?? []).length, 1);
  assert.equal((s.match(/data-act="task-done"/g) ?? []).length, 2);
  assert.match(html(h(MyTasks, { call: async () => ({}), initial: [] })), /bz-empty/);
  assert.match(SCREEN_CSS, /\.bz-task\.bz-overdue \.bz-meta\{color:var\(--warning/);
});

test('app mẫu qua HTTP: giao việc cho mình ⇒ Việc của tôi (quá hạn lên đầu) ⇒ Xong ⇒ hết', { skip }, async () => {
  assert.ok(['core.task.create', 'core.task.complete', 'core.task.mine', 'core.task.of'].every((k) => built.routes[k]), 'app mẫu gắn core.task.*');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const me = (await built.db.selectFrom('users').select('id').where('email', '=', 'chu-thu@vi-du.invalid').executeTakeFirstOrThrow()).id;
  const ts = await call('vidu.tai-san.create', { code: 'ts-0901', name: 'Máy in', loai: 'may-tinh', ngay_mua: '2026-05-01', nguyen_gia: '5000000' });
  const ref = `vidu.tai-san:${ts.id}`;
  await call('core.task.create', { ref, title: 'Không hạn', assignee: String(me) });
  await call('core.task.create', { ref, title: 'Quá hạn', assignee: String(me), due: '2020-01-01' });
  const mine = (await call('core.task.mine', {})).tasks;
  assert.deepEqual(mine.map((t) => t.title), ['Quá hạn', 'Không hạn']);
  assert.deepEqual(refTarget(mine[0].ref), { entity: 'vidu.tai-san', id: String(ts.id) });
  assert.equal((await call('core.task.of', { ref })).tasks.length, 2);
  for (const t of mine) await call('core.task.complete', { id: t.id });
  assert.deepEqual((await call('core.task.mine', {})).tasks, []);
});
