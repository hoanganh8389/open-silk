// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — minimal-app: zod / kysely / fastify exactly as the core resolves them (one copy shared with the core).
import { fromCore } from './core.mjs';

export const { z } = await fromCore('zod');
export const { sql } = await fromCore('kysely');
export const Fastify = (await fromCore('fastify')).default;
export const { serializerCompiler, validatorCompiler } = await fromCore('fastify-type-provider-zod');
