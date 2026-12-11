// @bizcity-layer P master-data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 07:27 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2b — ghép cặp hai ứng dụng: mã 4 số CHỈ để hai người xác nhận đã dán đúng khoá kết nối
//   (chủ 2026-12-01 chọn "Mã 4 số chỉ cho phần nhập tay": khoá vẫn nhập tay, mã không tạo kết nối). Kiểu "so số" (numeric comparison) của Bluetooth:
//   mã TÍNH TỪ bí mật khoá ⇒ hai bên có cùng khoá thấy cùng 4 số; bên đọc mã đọc qua điện thoại, bên kia gõ ⇒ máy tính lại từ khoá vừa dán ⇒ khớp / không khớp.
//   Mã không đi qua kết nối, không lưu ở đâu. Cách tính là hợp đồng chung giữa mọi app (vector packages/contracts/vectors/pair-check.vectors.json):
//     checkCode   = HMAC-SHA256(key = bí mật (UTF-8), msg = "bizcity_sync@1|pair-check|" + keyId) ⇒ 4 byte đầu (uint32 big-endian) mod 10000, đủ 4 chữ số
//     fingerprint = SHA-256(bí mật (UTF-8)) ⇒ 16 ký tự hex HOA đầu, nhóm 4 (vd "7F2A 91C0 4E13 B8D2")
//   Khác nhau một ký tự ở bí mật ⇒ mã khác nhau với xác suất 9 999 / 10 000 — đủ để bắt dán sai, KHÔNG phải để chống kẻ tấn công.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { listPeers } from './peer-delivery.js';
import { peerSourceOf } from './sync-inbound.js';

/**
 * HMAC info prefix (`bizcity_sync@1|pair-check|`) used to derive the 4-digit pairing check code of a sync key.
 * @bizcity-role GRD INT
 */
export const PAIR_CHECK_INFO = 'bizcity_sync@1|pair-check|';

/**
 * Derive the 4-digit check code for a key as HMAC-SHA256(secret, info + keyId) mod 10000, so two installations can confirm they hold the same secret.
 * @bizcity-role GRD
 */
export function pairCheckCode(secret: string, keyId: string): string {
  const mac = createHmac('sha256', Buffer.from(secret, 'utf8')).update(PAIR_CHECK_INFO + keyId, 'utf8').digest();
  return String(mac.readUInt32BE(0) % 10_000).padStart(4, '0');
}
/**
 * Return a display fingerprint of a secret: first 16 hex chars of its SHA-256, uppercase, grouped in fours.
 * @bizcity-role GRD
 */
export function keyFingerprint(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex').slice(0, 16).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

/**
 * A sync key in use with a peer installation: key id, direction (send / receive), display fingerprint and 4-digit check code.
 * @bizcity-role CTR GRD INT
 */
export interface PairKey { keyId: string; direction: 'gui' | 'nhan'; fingerprint: string; checkCode: string }
/**
 * Mọi khoá đang dùng với bản cài `peer`: chiều gửi (registerPeer.key) và chiều nhận (registerPeerSource.keys().active).
 * @bizcity-role INT GRD
 */
export async function pairKeys(tenantId: string, peer: string): Promise<PairKey[]> {
  const out: PairKey[] = [];
  const add = (keyId: string, secret: string, direction: PairKey['direction']) => {
    if (out.some((k) => k.keyId === keyId && k.direction === direction)) return;
    out.push({ keyId, direction, fingerprint: keyFingerprint(secret), checkCode: pairCheckCode(secret, keyId) });
  };
  const p = listPeers().find((d) => d.instance === peer);
  if (p) { const k = await p.key(tenantId); add(k.keyId, k.secret, 'gui'); }
  const s = peerSourceOf(peer);
  if (s) for (const [keyId, secret] of Object.entries((await s.keys()).active)) add(keyId, secret, 'nhan');
  return out;
}

/**
 * Bên gõ: so mã người đọc từ bên kia với mã tính từ khoá ĐÃ DÁN ở đây. So bằng thời gian hằng; không trả mã.
 * @bizcity-role GRD INT
 */
export async function pairCheck(tenantId: string, peer: string, code: string): Promise<{ match: boolean; keyId: string | null; keys: Omit<PairKey, 'checkCode'>[] }> {
  const keys = await pairKeys(tenantId, peer);
  const hit = keys.find((k) => k.checkCode.length === code.length && timingSafeEqual(Buffer.from(k.checkCode), Buffer.from(code)));
  return { match: !!hit, keyId: hit?.keyId ?? null, keys: keys.map(({ checkCode: _c, ...k }) => k) };
}
