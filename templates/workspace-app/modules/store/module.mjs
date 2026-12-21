// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:52 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — everything a contributor declares for a desk: two desks, one data source, two duties. Imports only @bizcity/module-sdk.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineAction, defineDesk, defineDuty, defineModule, defineWorkspaceSource, dutyAsSource, Errors, sql, workspaceWhere, z, placeDay } from '@bizcity/module-sdk';

const manifest = JSON.parse(readFileSync(new URL('./bizcity.module.json', import.meta.url), 'utf8'));
const PLACE = { branch: 'branch_id', warehouse: 'warehouse_id' };

const messages = {
  vi: { 'desk.keeper': 'Bàn thủ kho', 'desk.lead': 'Bàn trưởng cửa hàng', 'desk.region': 'Bàn quản lý vùng', 'block.queue': 'Việc của tôi', 'block.sales': 'Doanh số trong ngày', 'block.closing': 'Chốt ngày', 'figure.total': 'Tổng tiền', 'figure.orders': 'Số đơn', 'source.orders': 'Đơn hàng các máy gửi về', 'duty.stock': 'Đếm kho cuối ngày', 'duty.day': 'Chốt ngày cửa hàng', 'duty.region': 'Chốt ngày vùng', 'finding.cash': 'Tiền mặt lệch với đơn hàng' },
  en: { 'desk.keeper': 'Stock keeper', 'desk.lead': 'Store lead', 'desk.region': 'Region manager', 'block.queue': 'My work', 'block.sales': 'Sales of the day', 'block.closing': 'Day closing', 'figure.total': 'Total', 'figure.orders': 'Orders', 'source.orders': 'Orders delivered by the tills', 'duty.stock': 'Count stock at the end of the day', 'duty.day': 'Close the day of the store', 'duty.region': 'Close the day of the region', 'finding.cash': 'Cash differs from the orders' },
};

/** Orders received against orders due. `expected` null (nobody announced a number) stays null: the core shows "cannot tell", not "complete". */
const delivery = async (c, where) => {
  const { rows } = await sql`SELECT expected, received FROM store_deliveries WHERE tenant_id = ${c.tenantId} AND business_date = ${c.businessDate} AND ${where}`.execute(c.tx);
  const known = rows.length > 0 && rows.every((r) => r.expected !== null), expected = known ? rows.reduce((n, r) => n + r.expected, 0) : null, actual = rows.reduce((n, r) => n + r.received, 0);
  return { key: 'orders', labelKey: 'store:source.orders', state: expected === null ? 'unknown' : actual < expected ? 'missing' : 'complete', asOf: c.now.toISOString(), expected, actual };
};

defineWorkspaceSource({
  key: 'store.day-sales',
  async load(c) {
    const from = sql`FROM store_orders WHERE tenant_id = ${c.tenantId} AND business_date = ${c.businessDate} AND ${c.where(PLACE)}`;
    const [{ rows: [sum] }, { rows }] = [await sql`SELECT count(*)::text AS n, coalesce(sum(amount), 0)::text AS total ${from}`.execute(c.tx), await sql`SELECT id::text, customer, amount::text, cost::text ${from} ORDER BY id LIMIT 50`.execute(c.tx)];
    const stores = await sql`SELECT DISTINCT p.id::text FROM store_places p WHERE p.tenant_id = ${c.tenantId} AND p.kind = 'warehouse' AND ${c.where({ branch: 'p.parent_id', warehouse: 'p.id' })}`.execute(c.tx);
    const src = await delivery(c, sql`branch_id IN (SELECT parent_id FROM store_places WHERE tenant_id = ${c.tenantId} AND id::text = ANY(${stores.rows.map((r) => r.id)}::text[]))`);
    return { figures: [{ key: 'total', labelKey: 'store:figure.total', value: sum.total, unit: 'money' }, { key: 'orders', labelKey: 'store:figure.orders', value: sum.n, unit: 'count' }], rows, sources: [src] };
  },
});

const queue = { key: 'queue', kind: 'queue', titleKey: 'store:block.queue', permission: 'store:read' };
const sales = { key: 'sales', kind: 'figures', titleKey: 'store:block.sales', permission: 'store:read', source: 'store.day-sales', mask: { 'rows.*.cost': 'store:cost-read' } };
defineDesk({ key: 'store.keeper', version: 1, titleKey: 'store:desk.keeper', roles: ['keeper'], places: ['warehouse'], blocks: [queue, sales] });
defineDesk({ key: 'store.lead', version: 1, titleKey: 'store:desk.lead', roles: ['lead'], places: ['branch'], blocks: [queue, sales, { key: 'closing', kind: 'closing', titleKey: 'store:block.closing', permission: 'store:read', duty: 'store.close-day' }] });
defineDesk({ key: 'store.region', version: 1, titleKey: 'store:desk.region', roles: ['region'], places: ['org_unit'], blocks: [queue, sales, { key: 'closing', kind: 'closing', titleKey: 'store:block.closing', permission: 'store:read', duty: 'store.close-region' }] });

const places = async (c, kind) => (await sql`SELECT id::text, path FROM store_places WHERE tenant_id = ${c.tenantId} AND kind = ${kind} ORDER BY id`.execute(c.tx)).rows;
const right = { permission: 'store:read', signPermission: 'store:sign', reopenPermission: 'store:reopen' };
defineDuty({ type: 'store.count-stock', ruleVersion: 1, titleKey: 'store:duty.stock', seatRole: 'keeper', escalateRole: 'lead', ...right,
  expected: async (c) => (await places(c, 'warehouse')).map((p) => ({ place: { type: 'warehouse', id: p.id }, step: 'count' })),
  check: async (c) => ({ result: 'match', madeBy: ['system'], sources: [{ key: 'count', state: 'complete', asOf: c.now.toISOString(), expected: 1, actual: 1 }] }) });
defineDuty({ type: 'store.close-day', ruleVersion: 1, titleKey: 'store:duty.day', seatRole: 'lead', escalateRole: 'region', ...right, carryForward: ['SMALL-CASH-DIFF'],
  expected: async (c) => (await places(c, 'branch')).map((p) => ({ place: { type: 'branch', id: p.id }, step: 'close' })),
  async check(c, d) {
    const { rows: [o] } = await sql`SELECT coalesce(sum(amount), 0)::text AS total, count(*)::int AS n, coalesce(array_agg(DISTINCT created_by) FILTER (WHERE created_by <> ''), '{}') AS made FROM store_orders WHERE tenant_id = ${c.tenantId} AND business_date = ${c.businessDate} AND branch_id = ${d.place.id}`.execute(c.tx);
    const { rows: [x] } = await sql`SELECT cash::text, (cash - ${o.total}::numeric)::text AS diff FROM store_deliveries WHERE tenant_id = ${c.tenantId} AND business_date = ${c.businessDate} AND branch_id = ${d.place.id}`.execute(c.tx);
    const diff = Number(x?.diff ?? 0), findings = x?.cash != null && diff ? [{ code: Math.abs(diff) <= 5 ? 'SMALL-CASH-DIFF' : 'CASH-DIFF', severity: 'block', messageKey: 'store:finding.cash', data: { diff: x.diff } }] : [];
    return { result: x?.cash == null ? 'pending' : findings.length ? 'mismatch' : 'match', amount: Number(o.total), madeBy: o.made, findings, sources: [await delivery(c, sql`branch_id = ${d.place.id}`)],
      figures: [{ key: 'total', labelKey: 'store:figure.total', value: o.total, unit: 'money' }, { key: 'orders', labelKey: 'store:figure.orders', value: String(o.n), unit: 'count' }] };
  } });
defineDuty({ type: 'store.close-region', ruleVersion: 1, titleKey: 'store:duty.region', seatRole: 'region', escalateRole: 'owner', ...right,
  expected: async (c) => (await places(c, 'org_unit')).map((p) => ({ place: { type: 'org_unit', id: p.id }, step: 'close' })),
  async check(c, d) {
    const under = (await sql`SELECT b.id::text FROM store_places b JOIN store_places r ON r.tenant_id = b.tenant_id AND r.id = ${d.place.id} WHERE b.tenant_id = ${c.tenantId} AND b.kind = 'branch' AND starts_with(b.path, r.path || '\\') ORDER BY b.id`.execute(c.tx)).rows, sources = [];
    for (const b of under) sources.push(await dutyAsSource(c.tx, c.tenantId, { type: 'store.close-day', place: { type: 'branch', id: b.id }, businessDate: c.businessDate, step: 'close' }, `store-${b.id}`));
    return { result: 'match', madeBy: ['system'], sources }; // nobody typed this figure in: it is the sum of the store closings
  } });

// The module's own reads use the same filter, so a total, a search and a file never show more than the desk does.
const Order = z.object({ id: z.string(), customer: z.string(), amount: z.string(), warehouse: z.string() });
const read = async (ctx, { q, businessDate }) => {
  const { where } = await workspaceWhere(ctx, 'store:read', PLACE);
  const from = sql`FROM store_orders WHERE tenant_id = ${ctx.tenant.id} AND business_date = ${businessDate} AND ${where} AND (${q ?? ''} = '' OR customer ILIKE '%' || ${q ?? ''} || '%')`;
  const { rows: [sum] } = await sql`SELECT count(*)::int AS n, coalesce(sum(amount), 0)::text AS total ${from}`.execute(ctx.data.tx);
  return { ...sum, rows: (await sql`SELECT id::text, customer, amount::text, warehouse_id::text AS warehouse ${from} ORDER BY id LIMIT 500`.execute(ctx.data.tx)).rows };
};
const ListIn = z.object({ q: z.string().max(80).optional(), businessDate: z.string().date() });
const list = defineAction({ id: 'store.order.list', title: 'Orders', permission: 'store:read', seat: 'optional', effect: 'read', idempotency: 'natural', input: ListIn,
  output: z.object({ n: z.number(), total: z.string(), rows: z.array(Order) }), expose: { http: { method: 'GET', path: '/api/v1/m/store/orders' }, mcp: true, ai: 'read' }, handler: read });
const file = defineAction({ id: 'store.order.export', title: 'Orders as CSV', permission: 'store:read', seat: 'optional', effect: 'read', idempotency: 'natural', input: ListIn,
  output: z.object({ csv: z.string() }), expose: { http: { method: 'GET', path: '/api/v1/m/store/orders.csv' } },
  async handler(ctx, input) { return { csv: ['id,customer,amount', ...(await read(ctx, input)).rows.map((r) => `${r.id},${r.customer},${r.amount}`)].join('\n') }; } });
const create = defineAction({ id: 'store.order.create', title: 'Create an order', permission: 'store:order-create', seat: 'required', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ businessDate: z.string().date().optional(), warehouse: z.string().regex(/^\d+$/), customer: z.string().min(1).max(80), amount: z.string().regex(/^\d+(\.\d{1,2})?$/) }), output: z.object({ id: z.string() }),
  expose: { http: { method: 'POST', path: '/api/v1/m/store/orders' } },
  async handler(ctx, i) {
    // `seat: 'required'`: the core has already bound the seat named by the header to the person's live seats. The place comes from the stored warehouse, not from the request.
    const { rows: [w] } = await sql`SELECT parent_id::text AS branch FROM store_places WHERE tenant_id = ${ctx.tenant.id} AND kind = 'warehouse' AND id = ${i.warehouse}`.execute(ctx.data.tx);
    if (!w) throw Errors.notFound('Warehouse not found');
    await ctx.seat.require('store:order-create', { branchId: w.branch, warehouseId: i.warehouse });
    // [2026-12-22 12:45 AM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024) — no day named: the business day of that store now, by the same calendar as its desk
    const day = i.businessDate ?? await placeDay(ctx.data.tx, ctx.tenant.id, { type: 'branch', id: w.branch }, new Date());
    const { rows: [r] } = await sql`INSERT INTO store_orders (tenant_id, business_date, branch_id, warehouse_id, customer, amount, cost, created_by) VALUES (${ctx.tenant.id}, ${day}, ${w.branch}, ${i.warehouse}, ${i.customer}, ${i.amount}, 0, ${ctx.actor.id}) RETURNING id::text`.execute(ctx.data.tx);
    return { id: r.id };
  } });

export default { ...defineModule({ manifest, actions: [create, list, file], messages }), dir: fileURLToPath(new URL('.', import.meta.url)) };
