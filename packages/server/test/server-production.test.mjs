// [2026-12-05 05:25 PM Johnny Chu - Chu Hoàng Anh] UAR-01 — ca production riêng tệp: từ chối thì server đóng pool dùng chung của tiến trình (một app mỗi tiến trình).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const S = await import('../dist/index.js');
await csdlMoi('oc_t_server_prod');

test('production: module chưa cài ⇒ UAR_MODULE_NOT_INSTALLED (start không cài thay)', { skip }, async () => {
  const m = { manifest: { key: 'srv-chua-cai', version: '1.0.0' } };
  await assert.rejects(S.createServer({ modules: [m], profile: 'production' }), (e) => e.code === 'UAR_MODULE_NOT_INSTALLED' && e.details.some((d) => /srv-chua-cai: not installed/.test(d)));
});

// [2026-12-05 09:20 PM Johnny Chu - Chu Hoàng Anh] UAR-02a — production + lock lệch ⇒ UAR_LOCK_DRIFT trước khi chạm sổ module (ca riêng tệp vì từ chối đóng pool)
test('production: lockfile lệch mã đang chạy ⇒ UAR_LOCK_DRIFT', { skip }, async () => {
  const lock = await S.computeLock({ app: { id: 'p-app', version: '1.0.0' } });
  const bad = { ...lock, core: { version: '0.0.1' } };
  bad.digest = S.lockDigest(bad); // lock "hợp lệ" nhưng khoá bản lõi khác
  await assert.rejects(S.createServer({ profile: 'production', lock: bad }), (e) => e.code === 'UAR_LOCK_DRIFT' && e.details.some((d) => /core 0\.0\.1 locked/.test(d)));
});

// [2026-12-05 11:45 PM Johnny Chu - Chu Hoàng Anh] UAR-02c — production + registry khoá khác registry đang lắp ⇒ UAR_LOCK_DRIFT
test('production: registry trong lock lệch ⇒ UAR_LOCK_DRIFT', { skip }, async () => {
  const lock = await S.computeLock({ app: { id: 'p-app', version: '1.0.0' }, registry: 'sha256:' + '0'.repeat(64) });
  await assert.rejects(S.createServer({ profile: 'production', lock }), (e) => e.code === 'UAR_LOCK_DRIFT' && e.details.some((d) => /^registry sha256:0000/.test(d)));
});
