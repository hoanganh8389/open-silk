// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-02 08:07 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 — Kết nối + Chủ dữ liệu trên app mẫu (CHỈ máy chạy thử, VI_DU_DEV=1):
//   một trục "Tài sản" (defineAxis, đọc bảng vd_tai_san cho bước ánh xạ), hai bản cài THỬ — "ke-toan-mau" (bản cài này gửi tới, địa chỉ cục bộ không có ai nghe
//   ⇒ màn hiện đúng trạng thái "chưa có biên nhận") và "pos-mau" (chỉ nhận). Khoá ghép cặp sinh ngẫu nhiên mỗi lần chạy, không có bí mật trong mã.
//   Nạp tệp này = khai trục + bản cài (một lần mỗi tiến trình) ⇒ chỉ app.mjs nạp khi bật `ketNoi`; test không nạp.
import { randomBytes } from 'node:crypto';

const P = (f) => new URL(`../../packages/platform/dist/${f}`, import.meta.url).href;
const { configureInstance, instanceOrUndefined } = await import(P('core/instance.js'));
const { defineAxis } = await import(P('core/axes.js'));
const { registerPeer } = await import(P('core/peer-delivery.js'));
const { registerPeerSource } = await import(P('core/sync-inbound.js'));
const { SYNC_MAILBOX_ACTIONS } = await import(P('core/sync-mailbox.js'));
const { AUTHORITY_ACTIONS } = await import(P('entity/authority.js'));
const { SYNC_RECEIVER_ACTIONS } = await import(P('core/sync/receiver-actions.js'));
const { KET_NOI } = await import('../ket-noi.mjs');

if (!instanceOrUndefined()) configureInstance(KET_NOI.self);

defineAxis({
  axis: KET_NOI.axis, label: 'Tài sản', module: 'vidu', entityType: 'vd_tai_san', eventPrefix: 'vidu.tai-san.',
  async records(tx, _tenantId, { cursor, limit }) {
    let q = tx.selectFrom('vd_tai_san').select(['id', 'code', 'loai', 'name']).where('archived_at', 'is', null).orderBy('id').limit(limit + 1);
    if (cursor) q = q.where('id', '>', cursor);
    const rows = await q.execute();
    const items = rows.slice(0, limit).map((r) => ({ id: String(r.id), code: r.code, kind: r.loai, name: r.name }));
    return { items, nextCursor: rows.length > limit ? items[items.length - 1].id : null };
  },
  async count(tx) { const r = await tx.selectFrom('vd_tai_san').select((e) => e.fn.countAll().as('n')).where('archived_at', 'is', null).executeTakeFirst(); return Number(r?.n ?? 0); },
});

const khoaThu = randomBytes(24).toString('hex'); // khoá ghép cặp THỬ, chỉ sống trong tiến trình này
registerPeer({ instance: 'ke-toan-mau', url: 'http://127.0.0.1:9/khong-co-ai-nghe', on: ['vidu.tai-san.created'], key: async () => ({ keyId: 'thu-1', secret: khoaThu }) });
registerPeerSource({ instance: 'pos-mau', on: ['vidu.ban-hang.created'], keys: async () => ({ active: { 'thu-pos': khoaThu } }) });

// [2026-12-02 11:44 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 Đối soát — nguồn digest THỬ: chủ "pos-mau" có 2 khách mà bản chiếu ở đây chưa nhận ⇒ màn thấy "lệch 2 dòng" thật
const { registerDigestSource } = await import(P('core/sync/reconcile.js'));
const { SYNC_RECONCILE_ACTIONS } = await import(P('core/sync/reconcile-actions.js'));
registerDigestSource({ peer: KET_NOI.doiSoat.peer, axis: KET_NOI.doiSoat.axis, digest: async () => [{ id: 'kh-thu-1', version: 1 }, { id: 'kh-thu-2', version: 1 }] });

export const KET_NOI_ACTIONS = [...SYNC_MAILBOX_ACTIONS, ...AUTHORITY_ACTIONS, ...SYNC_RECEIVER_ACTIONS, ...SYNC_RECONCILE_ACTIONS];

const { emitEvent } = await import(P('core/events.js'));
const { dispatchPeersOnce } = await import(P('core/peer-delivery.js'));

/** Dữ liệu thử (idempotent): dòng chủ dữ liệu của trục mẫu (bản cài này là chủ) + MỘT sự kiện thử gửi "ke-toan-mau" (để Chờ gửi / Hộp thư / mở gói có dòng thật). */
export async function seedKetNoi(db, tenantId) {
  await db.insertInto('data_authority').values({ tenant_id: tenantId, axis: KET_NOI.axis, owner_instance: KET_NOI.self }).onConflict((oc) => oc.doNothing()).execute();
  const da = await db.selectFrom('event_outbox').select('id').where('tenant_id', '=', tenantId).where('subject', '=', 'vidu.tai-san:thu').executeTakeFirst();
  if (!da) await db.transaction().execute((trx) => emitEvent(trx, { tenantId: String(tenantId), type: 'vidu.tai-san.created', subject: 'vidu.tai-san:thu', source: 'vidu', data: { thu: true, ghiChu: 'gói thử của app mẫu' }, actor: { kind: 'system', id: 'vi-du' } }));
}

/** Máy chạy thử: chạy bộ gửi tới bản cài liên kết theo nhịp (máy thật chạy worker của lõi). Địa chỉ "ke-toan-mau" không có ai nghe ⇒ lỗi + thử lại đúng như thật. */
export function startDispatch(ms = 10_000) {
  const t = setInterval(() => { dispatchPeersOnce().catch(() => {}); }, ms);
  t.unref?.();
  return () => clearInterval(t);
}
