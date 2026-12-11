// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — chạy check song song trên worker_threads, chuyển từ open-ketoan tests/conformance/lib/pool.mjs
/**
 * Mỗi worker nhận một check, dựng ngữ cảnh riêng, trả kết quả thuần JSON.
 * Một check treo quá `timeoutMs` ⇒ bị cắt, worker được thay mới, kết quả lỗi.
 */
import { Worker } from 'node:worker_threads';
import type { WorkerTask } from './worker.js';

const WORKER = new URL('./worker.js', import.meta.url);

export interface PoolResult { ok: boolean; result?: any; error?: string; ms: number; crashed?: boolean }

/** Chạy các check trên `size` worker song song; giữ thứ tự kết quả theo `tasks`. */
export async function runPool(tasks: WorkerTask[], { size = 4, timeoutMs = 120_000 }: { size?: number; timeoutMs?: number } = {}): Promise<PoolResult[]> {
  const results: PoolResult[] = new Array(tasks.length);
  let next = 0;
  async function lane(): Promise<void> {
    let worker = new Worker(WORKER);
    try {
      while (next < tasks.length) {
        const i = next++;
        const r = await call(worker, tasks[i]!, timeoutMs);
        results[i] = r;
        if (r.crashed) { await worker.terminate().catch(() => {}); worker = new Worker(WORKER); }
      }
    } finally {
      await worker.terminate().catch(() => {});
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(size, tasks.length)) }, lane));
  return results;
}

function call(worker: Worker, task: WorkerTask, timeoutMs: number): Promise<PoolResult> {
  return new Promise((resolve) => {
    const started = Date.now();
    const done = (r: PoolResult): void => { clearTimeout(timer); worker.off('message', onMessage); worker.off('error', onError); resolve(r); };
    const onMessage = (m: PoolResult): void => done(m);
    const onError = (e: unknown): void => done({ ok: false, crashed: true, error: String((e as Error)?.stack ?? e), ms: Date.now() - started });
    const timer = setTimeout(() => done({ ok: false, crashed: true, error: `quá ${timeoutMs} ms`, ms: timeoutMs }), timeoutMs);
    worker.on('message', onMessage);
    worker.on('error', onError);
    worker.postMessage(task);
  });
}
