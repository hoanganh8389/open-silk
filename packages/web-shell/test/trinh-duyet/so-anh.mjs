// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:56 PM Võ Hoàng] VFER-024 (ADR-0025 D4) — so ảnh chụp với ảnh mốc theo hệ điều hành, đếm điểm lệch bằng canvas ngay trong trình duyệt (không thư viện ảnh).
//   Mốc: packages/web-shell/test/anh-moc/<win32|darwin|linux>/<tên>.png · trần 200 KB một ảnh, 1 MB cả thư mục · BIZCITY_GHI_ANH_MOC=1 ghi lại mốc có chủ ý.
//   Lúc đầu CHỈ CẢNH BÁO: lệch quá ngưỡng ⇒ in ⚠ và trả { canhBao }, ca test không đỏ (bật chặn là quyết định riêng — ADR-0025 Q-0025-2).
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const THU_MUC_MOC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../anh-moc', process.platform);
export const TRAN_MOT_ANH = 200 * 1024;
export const TRAN_CA_THU_MUC = 1024 * 1024;

/** Tổng dung lượng các ảnh mốc (mọi hệ điều hành). */
export function dungLuongMoc(goc = path.dirname(THU_MUC_MOC)) {
  if (!existsSync(goc)) return 0;
  let n = 0;
  for (const d of readdirSync(goc)) {
    const p = path.join(goc, d);
    if (statSync(p).isDirectory()) n += dungLuongMoc(p); else if (p.endsWith('.png')) n += statSync(p).size;
  }
  return n;
}

/** Đếm điểm lệch giữa hai PNG (base64) trong trang: kênh lệch > `sai` (0–255) ⇒ một điểm lệch. Khác cỡ ⇒ { khacCo }. */
export async function demLech(trang, a, b, sai) {
  return trang.eval(`(async () => {
    const nap = (s) => new Promise((ok, loi) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => loi(new Error('ảnh hỏng')); i.src = 'data:image/png;base64,' + s; });
    const [x, y] = await Promise.all([nap(${JSON.stringify(a)}), nap(${JSON.stringify(b)})]);
    if (x.width !== y.width || x.height !== y.height) return { khacCo: [x.width + 'x' + x.height, y.width + 'x' + y.height] };
    const ve = (i) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
    const p = ve(x), q = ve(y); let lech = 0;
    for (let k = 0; k < p.length; k += 4) if (Math.max(Math.abs(p[k] - q[k]), Math.abs(p[k + 1] - q[k + 1]), Math.abs(p[k + 2] - q[k + 2]), Math.abs(p[k + 3] - q[k + 3])) > ${Number(sai)}) lech++;
    return { lech, tong: p.length / 4 };
  })()`);
}

/**
 * So ảnh `png` (Buffer) với mốc `ten`. Trả { trangThai: 'khop' | 'canh-bao' | 'chua-co-moc' | 'da-ghi', tiLe?, lech?, tong?, khacCo? }.
 * `nguong` = tỉ lệ điểm lệch cho phép (mặc định 0,5 %).
 */
export async function soVoiMoc(trang, ten, png, { nguong = 0.005, sai = 24 } = {}) {
  if (!/^[a-z0-9-]+$/.test(ten)) throw new Error(`tên ảnh mốc chỉ gồm a-z 0-9 -: ${ten}`);
  const f = path.join(THU_MUC_MOC, `${ten}.png`);
  if (process.env.BIZCITY_GHI_ANH_MOC === '1') {
    if (png.length > TRAN_MOT_ANH) throw new Error(`ảnh mốc ${ten} ${Math.round(png.length / 1024)} KB > trần ${TRAN_MOT_ANH / 1024} KB — chụp vùng nhỏ hơn`);
    const cu = existsSync(f) ? statSync(f).size : 0;
    if (dungLuongMoc() - cu + png.length > TRAN_CA_THU_MUC) throw new Error(`thư mục ảnh mốc sẽ vượt trần ${TRAN_CA_THU_MUC / 1024} KB`);
    mkdirSync(THU_MUC_MOC, { recursive: true });
    writeFileSync(f, png);
    return { trangThai: 'da-ghi' };
  }
  if (!existsSync(f)) { console.log(`⚠ so ảnh ${ten}: chưa có ảnh mốc cho ${process.platform} (BIZCITY_GHI_ANH_MOC=1 để ghi)`); return { trangThai: 'chua-co-moc' }; }
  const r = await demLech(trang, readFileSync(f).toString('base64'), png.toString('base64'), sai);
  if (r.khacCo) { console.log(`⚠ so ảnh ${ten}: khác cỡ mốc ${r.khacCo[0]} ↔ nay ${r.khacCo[1]} (chỉ cảnh báo)`); return { trangThai: 'canh-bao', khacCo: r.khacCo }; }
  const tiLe = r.lech / r.tong;
  if (tiLe > nguong) { console.log(`⚠ so ảnh ${ten}: lệch ${r.lech}/${r.tong} điểm (${(tiLe * 100).toFixed(2)} % > ${(nguong * 100).toFixed(2)} %) — chỉ cảnh báo`); return { trangThai: 'canh-bao', tiLe, lech: r.lech, tong: r.tong }; }
  return { trangThai: 'khop', tiLe, lech: r.lech, tong: r.tong };
}
