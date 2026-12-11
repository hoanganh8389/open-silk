// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — worker chạy một check, chuyển từ open-ketoan tests/conformance/lib/worker.mjs
import { parentPort } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { buildContext } from './context.js';
import { loadChecks } from './discover.js';

export interface WorkerTask { file: string; id: string; root: string; mode: string; args: Record<string, unknown>; contextModule?: string }

// Mỗi worker giữ ngữ cảnh theo (gốc, chế độ, mô-đun ngữ cảnh) để các check cùng gốc dùng chung bộ đệm tệp.
const contexts = new Map<string, Promise<unknown>>();

parentPort?.on('message', async (task: WorkerTask) => {
  const started = Date.now();
  try {
    const check = (await loadChecks(pathToFileURL(task.file).href)).find((c) => c.id === task.id);
    if (!check) throw new Error(`không thấy check ${task.id} trong ${task.file}`);
    const k = `${task.root}|${task.mode}|${task.contextModule ?? ''}`;
    if (!contexts.has(k)) contexts.set(k, buildContext({ root: task.root, mode: task.mode, args: task.args, ...(task.contextModule ? { contextModule: task.contextModule } : {}) }));
    const result = await check.run(await contexts.get(k));
    parentPort!.postMessage({ ok: true, result, ms: Date.now() - started });
  } catch (e) {
    parentPort!.postMessage({ ok: false, error: String((e as Error)?.stack ?? e), ms: Date.now() - started });
  }
});
