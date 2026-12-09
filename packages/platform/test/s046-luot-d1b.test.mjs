// [2026-12-08 11:45 PM Johnny Chu - Chu Hoàng Anh] S046-15 — lượt D1b: OpenTelemetry SDK là phụ thuộc tuỳ chọn của @bizcity/platform.
//   Có SDK: span, traceId, ngữ cảnh async và traceparent như cũ (api nạp ESM, SDK nạp require — chung một bản đăng ký toàn cục).
//   Thiếu SDK (giả bằng _setTracingSdkLoader ném MODULE_NOT_FOUND): initTracing trả null, không ném, traced / withSpan vẫn chạy, không traceId.
//   Mỗi ca một tiến trình con vì initTracing chỉ bật một lần cho tiến trình.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const tracing = new URL('../dist/core/tracing.js', import.meta.url).href;
const run = (code) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: { ...process.env, OTEL_SDK_DISABLED: '', OTEL_EXPORTER_OTLP_ENDPOINT: '' } }).trim().split('\n').at(-1));

test('package.json: chỉ @opentelemetry/api là phụ thuộc cứng; bảy gói SDK ở optionalDependencies', () => {
  const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'));
  assert.deepEqual(Object.keys(pkg.dependencies).filter((k) => k.startsWith('@opentelemetry/')), ['@opentelemetry/api']);
  assert.deepEqual(Object.keys(pkg.optionalDependencies).sort(), [
    '@opentelemetry/context-async-hooks', '@opentelemetry/core', '@opentelemetry/exporter-trace-otlp-http', '@opentelemetry/instrumentation',
    '@opentelemetry/instrumentation-undici', '@opentelemetry/resources', '@opentelemetry/sdk-trace',
  ]);
});

test('có SDK: initTracing bật; span có traceId; ngữ cảnh đi qua await; traceparent đúng khuôn; span tới chỗ nghe tại chỗ', () => {
  const r = run(`
    const t = await import(${JSON.stringify(tracing)});
    const p = t.initTracing();
    const seen = [];
    t.addLocalSpanSink((s) => seen.push(s.name));
    const inner = await t.withSpan('ngoai', {}, async () => { await new Promise((ok) => setTimeout(ok, 5)); return { id: t.currentTraceId(), tp: t.currentTraceparent() }; });
    console.log(JSON.stringify({ provider: p !== null, missing: t.tracingSdkMissing(), id: inner.id ?? null, tp: inner.tp, seen }));
  `);
  assert.equal(r.provider, true);
  assert.equal(r.missing, null);
  assert.match(r.id, /^[0-9a-f]{32}$/);
  assert.match(r.tp, new RegExp(`^00-${r.id}-[0-9a-f]{16}-0[01]$`));
  assert.deepEqual(r.seen, ['ngoai']);
});

test('thiếu SDK (cài --omit=optional): initTracing trả null, không ném; traced / withSpan vẫn chạy, không traceId; lý do đọc được', () => {
  const r = run(`
    const t = await import(${JSON.stringify(tracing)});
    t._setTracingSdkLoader(() => { const e = new Error("Cannot find module '@opentelemetry/sdk-trace'"); e.code = 'MODULE_NOT_FOUND'; throw e; });
    const p = t.initTracing();
    const a = t.traced('dong-bo', {}, () => 1 + 1);
    const b = await t.withSpan('bat-dong-bo', {}, async () => t.currentTraceId() ?? null);
    console.log(JSON.stringify({ provider: p, a, b, tp: t.currentTraceparent(), missing: t.tracingSdkMissing() }));
  `);
  assert.deepEqual({ provider: r.provider, a: r.a, b: r.b, tp: r.tp }, { provider: null, a: 2, b: null, tp: null });
  assert.match(r.missing, /thiếu gói OpenTelemetry SDK \(MODULE_NOT_FOUND\)/);
});
