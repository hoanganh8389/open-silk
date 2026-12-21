// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:52 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — the static module list and the migration source of the app.
import { fileURLToPath } from 'node:url';
import store from './modules/store/module.mjs';

export const modules = [store];
export const migrations = [{ name: 'workspace-app', dir: fileURLToPath(new URL('./migrations', import.meta.url)) }];
