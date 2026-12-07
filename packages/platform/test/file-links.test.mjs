// [2026-12-02 10:48 PM Johnny Chu - Chu Hoàng Anh] KHUNG-FILE-1 — đường dẫn ký tải tệp đính kèm trên Postgres thật + Fastify thật (inject):
//   xin đường dẫn theo quyền ⇒ tải không cần phiên; vé sửa / hết hạn / sai khuôn ⇒ 403 / 410; tệp đã gỡ hoặc mất trên ổ ⇒ 404; đơn vị khác
//   không xin được; chỉ ảnh / PDF / chữ mở trong trình duyệt (HTML luôn tải về); header an toàn; tên tệp tiếng Việt đúng RFC 5987; nhật ký cấp + tải.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'fl-'));
const url = await csdlMoi('oc_t_file_links');
const F = await import('../dist/core/file-links.js');
const { documents } = await import('../dist/core/documents.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');
const Fastify = (await import('fastify')).default;

const app = Fastify();
await F.mountFileLinks(app);
let c, t1, t2; const tep = {};
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'tep-1'); t2 = await themDonVi(url, 'tep-2');
  c = new pg.Client({ connectionString: url }); await c.connect();
  const gan = (t, name, type, s) => db.transaction().execute((trx) => documents.attach(trx, t, 'thu.don:1', { fileName: name, contentType: type, data: Buffer.from(s) }, {}, 'user:1'));
  tep.pdf = await gan(t1, 'Hợp đồng số 1.pdf', 'application/pdf', '%PDF-1.4 thu');
  tep.png = await gan(t1, 'anh.png', 'image/png', '\x89PNG thu');
  tep.html = await gan(t1, 'trang.html', 'text/html', '<script>alert(1)</script>');
  tep.go = await gan(t1, 'se-go.txt', 'text/plain', 'sẽ gỡ');
  tep.mat = await gan(t1, 'mat.txt', 'text/plain', 'sẽ mất trên ổ');
  tep.khac = await gan(t2, 'cua-don-vi-khac.txt', 'text/plain', 'bí mật đơn vị 2');
});
after(async () => { await app.close(); await c?.end(); await db.destroy(); rmSync(process.env.DATA_DIR, { recursive: true, force: true }); });
let k = 0;
const xin = (attachmentId, extra = {}, auth = nguoi(t1, 1, 'documents:read'), via) => runAction(F.filesLinkAction, { attachmentId, ...extra }, { auth, requestId: `r-tep-${++k}`, ...(via ? { via } : {}) });
const tai = (u) => app.inject({ method: 'GET', url: u });

test('vé (thuần): đúng ⇒ đọc được; sửa một ký tự / sai khuôn ⇒ FILE_LINK_INVALID; quá hạn ⇒ FILE_LINK_EXPIRED; không giải nội dung trước khi chữ ký đúng', () => {
  const now = 1_800_000_000;
  const v = F.signFileTicket({ t: '5', a: '9', e: now + 60, d: 'a' });
  assert.deepEqual(F.verifyFileTicket(v, now).ticket, { v: 1, t: '5', a: '9', e: now + 60, d: 'a' });
  const [b, s] = v.split('.');
  const doi = Buffer.from(JSON.stringify({ v: 1, t: '6', a: '9', e: now + 60, d: 'a' })).toString('base64url');
  assert.equal(F.verifyFileTicket(`${doi}.${s}`, now).why, 'FILE_LINK_INVALID', 'đổi đơn vị mà giữ chữ ký');
  assert.equal(F.verifyFileTicket(`${b}.${s.slice(0, -1)}${s.at(-1) === 'A' ? 'B' : 'A'}`, now).why, 'FILE_LINK_INVALID');
  assert.equal(F.verifyFileTicket('khong-phai-ve', now).why, 'FILE_LINK_INVALID');
  assert.equal(F.verifyFileTicket(v, now + 61).why, 'FILE_LINK_EXPIRED');
});

test('xin + tải: không cần phiên; đúng nội dung; tải về (attachment) với tên tiếng Việt RFC 5987; header an toàn; nhật ký cấp + tải', { skip }, async () => {
  const r = (await xin(tep.pdf.id)).data;
  assert.ok(r.url.startsWith('/api/v1/files/dl?t=') && Date.parse(r.expiresAt) - Date.now() <= F.FILE_LINK_TTL_DEFAULT * 1000 + 2000);
  assert.deepEqual([r.fileName, r.inline], ['Hợp đồng số 1.pdf', false]);
  const res = await tai(r.url);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body, '%PDF-1.4 thu');
  assert.equal(res.headers['content-type'], 'application/octet-stream');
  assert.match(res.headers['content-disposition'], /^attachment; filename="H_p __ng s_ 1\.pdf"; filename\*=UTF-8''H%E1%BB%A3p%20%C4%91%E1%BB%93ng%20s%E1%BB%91%201\.pdf$/);
  assert.deepEqual([res.headers['x-content-type-options'], res.headers['content-security-policy'], res.headers['referrer-policy']], ['nosniff', "sandbox; default-src 'none'", 'no-referrer']);
  assert.match(res.headers['cache-control'], /^private, max-age=\d+$/);
  const log = (await c.query(`SELECT action, actor FROM audit_logs WHERE object_type = 'attachment' AND object_id = $1 ORDER BY id`, [tep.pdf.id])).rows;
  assert.deepEqual(log.map((x) => [x.action, x.actor]), [['file.link', 'user:1'], ['file.download', 'file-link']]);
});

test('mở trong trình duyệt chỉ với ảnh / PDF / chữ; HTML xin inline vẫn tải về nhị phân', { skip }, async () => {
  const png = (await xin(tep.png.id, { inline: true })).data;
  const r1 = await tai(png.url);
  assert.deepEqual([png.inline, r1.headers['content-type'], r1.headers['content-disposition'].split(';')[0]], [true, 'image/png', 'inline']);
  const html = (await xin(tep.html.id, { inline: true })).data;
  const r2 = await tai(html.url);
  assert.deepEqual([html.inline, r2.headers['content-type'], r2.headers['content-disposition'].split(';')[0]], [false, 'application/octet-stream', 'attachment']);
});

test('vé hết hạn ⇒ 410; vé sửa ⇒ 403; tệp đã gỡ (vé còn hạn) ⇒ 404; tệp mất trên ổ ⇒ 404; đơn vị khác / tệp lạ ⇒ NOT_FOUND khi xin', { skip }, async () => {
  const cu = F.signFileTicket({ t: String(t1), a: String(tep.pdf.id), e: Math.floor(Date.now() / 1000) - 1, d: 'a' });
  assert.equal((await tai(`/api/v1/files/dl?t=${cu}`)).statusCode, 410);
  const ok = (await xin(tep.pdf.id)).data.url;
  assert.equal((await tai("/api/v1/files/dl")).statusCode, 403, "thiếu vé");
  assert.equal((await tai(ok.slice(0, -2) + (ok.endsWith('AA') ? 'BB' : 'AA'))).statusCode, 403);
  const go = (await xin(tep.go.id)).data.url;
  await db.transaction().execute((trx) => documents.archiveAttachment(trx, t1, String(tep.go.id), 'user:1'));
  assert.equal((await tai(go)).statusCode, 404, 'gỡ rồi thì vé cũ vô dụng');
  const mat = (await xin(tep.mat.id)).data.url;
  const row = (await c.query('SELECT storage_path FROM document_attachments WHERE id = $1', [tep.mat.id])).rows[0];
  rmSync(path.join(process.env.DATA_DIR, 'attachments', String(t1), row.storage_path));
  assert.equal((await tai(mat)).statusCode, 404);
  assert.equal(await ma(xin(tep.khac.id)), 'NOT_FOUND', 'không xin được tệp của đơn vị khác');
  assert.equal(await ma(xin('999999')), 'NOT_FOUND');
});

test('quyền: không có documents:read ⇒ FORBIDDEN; trợ lý không xin được; hạn ngoài khung ⇒ lỗi', { skip }, async () => {
  assert.equal(await ma(xin(tep.pdf.id, {}, nguoi(t1, 2))), 'FORBIDDEN');
  assert.equal(await ma(xin(tep.pdf.id, {}, nguoi(t1, 1, 'documents:read'), 'mcp:thu')), 'FORBIDDEN');
  assert.equal(await ma(xin(tep.pdf.id, { ttlSec: 7200 })), 'ZOD');
});
