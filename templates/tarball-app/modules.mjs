// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 11:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-01 — the static module list and the app's migration source. Add a module = one import line.
import { fileURLToPath } from 'node:url';
import hello from './modules/hello/module.mjs';

export const modules = [hello];
export const migrations = [{ name: 'tarball-app', dir: fileURLToPath(new URL('./migrations', import.meta.url)) }];
