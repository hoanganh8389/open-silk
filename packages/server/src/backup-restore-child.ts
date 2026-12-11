// @bizcity-layer S server
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — thêm nhãn lớp @bizcity-layer còn thiếu; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 — tiến trình con của verifyBackupAt: khôi phục MỘT bản vào CSDL tạm
//   (DATABASE_URL do tiến trình cha đặt: lõi đọc cấu hình lúc nạp ⇒ một tiến trình cho một CSDL). argv[2] = JSON { file, lock, allowOtherArtifact,
//   toolsModule }. In một dòng JSON { ok, data | error } rồi thoát 0 / 1.
import { pathToFileURL } from 'node:url';
import type { InstancePgTools } from './instance-transfer.js';

const done = async (line: unknown, code: number) => { console.log(JSON.stringify(line)); await (await import('./index.js')).closeDatabase().catch(() => {}); process.exit(code); };
const arg = JSON.parse(process.argv[2] ?? '{}') as { file: string; lock: unknown; allowOtherArtifact: boolean; toolsModule: string | null };
try {
  const { restoreInstance } = await import('./index.js');
  const tools = arg.toolsModule ? ((await import(/^file:/.test(arg.toolsModule) ? arg.toolsModule : pathToFileURL(arg.toolsModule).href)).default as InstancePgTools) : undefined;
  const r = await restoreInstance({ file: arg.file, lock: arg.lock as never, allowOtherArtifact: arg.allowOtherArtifact, ...(tools ? { tools } : {}) });
  await done({ ok: true, data: { restoredTables: r.restoredTables, restoredRows: r.restoredRows, artifactDiff: r.artifactDiff } }, 0);
} catch (e) {
  const err = e as { code?: string; message?: string; details?: string[]; remedy?: string };
  const code = err.code ?? 'UAR_STATE';
  const message = String(err.message ?? e).replace(`${code}: `, '').split(' — ')[0]; // UarError gắn sẵn mã + chi tiết vào message
  await done({ ok: false, error: { code, message, details: err.details ?? [], remedy: err.remedy ?? '' } }, 1);
}
