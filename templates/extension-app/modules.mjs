// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 09:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 — the extension's module list and migration source. Items, units, categories stay in the core / Distribution.
import { fileURLToPath } from 'node:url';
import computerSpecs from './modules/computer-specs/module.mjs';

export const modules = [computerSpecs];
export const migrations = [{ name: 'computer-shop-extension', dir: fileURLToPath(new URL('./migrations', import.meta.url)) }];
