// [2026-12-03 12:20 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 — đọc ngược zip cho test (độc lập với cách ghi)
import assert from 'node:assert/strict';
import { inflateRawSync, crc32 as zcrc } from 'node:zlib';

/** Đọc zip theo thư mục trung tâm (độc lập với cách ghi): trả { tên: Buffer } và kiểm CRC từng phần. */
export function unzip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd > 0, 'có bản ghi kết thúc');
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let i = 0; i < n; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const method = buf.readUInt16LE(p + 10); const crc = buf.readUInt32LE(p + 16); const csize = buf.readUInt32LE(p + 20); const size = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28); const el = buf.readUInt16LE(p + 30); const cl = buf.readUInt16LE(p + 32); const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nl).toString('utf8');
    assert.equal(buf.readUInt32LE(off), 0x04034b50, `phần ${name}: đầu tệp cục bộ`);
    const lnl = buf.readUInt16LE(off + 26); const lel = buf.readUInt16LE(off + 28);
    const raw = buf.subarray(off + 30 + lnl + lel, off + 30 + lnl + lel + csize);
    const data = method === 8 ? inflateRawSync(raw) : raw;
    assert.equal(data.length, size, `phần ${name}: cỡ`);
    assert.equal(zcrc(data), crc, `phần ${name}: CRC`);
    out[name] = data;
    p += 46 + nl + el + cl;
  }
  return out;
}
