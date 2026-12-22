// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:48 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — contract test kit of opensilk_workspace@1 for apps: is the installed contract the expected one, is what the app registered usable, and seats for its tests
/**
 *   import { checkWorkspace } from '@bizcity/testing/workspace';
 *   await import('../modules.mjs');                       // registers desks, sources, duties
 *   assert.deepEqual((await checkWorkspace()).errors, []);
 *
 * No database is needed for `checkContract` and `checkWorkspace`. The seat helpers write to a test database made by `freshDb`.
 */
import pg from 'pg';

/**
 * One finding of the kit. `error` fails the check; `note` is for a person to read.
 * @bizcity-role TST CTR
 */
export interface WorkspaceFinding { level: 'error' | 'note'; code: string; where: string; message: string }
/**
 * Result of `checkWorkspace`: findings, and how much was looked at, so an empty registration cannot pass for a good one.
 * @bizcity-role TST CTR
 */
export interface WorkspaceCheckReport { ok: boolean; errors: WorkspaceFinding[]; notes: WorkspaceFinding[]; checked: { vectors: number; desks: number; sources: number; duties: number } }

/**
 * Run the fixtures of the contract against the installed code: closing states, block results, duty identity. Returns the number of vectors and what disagreed.
 * @bizcity-role TST
 */
export async function checkContract(): Promise<{ vectors: number; errors: WorkspaceFinding[] }> {
  const { closingState, DeskTemplateSchema, DutyCheckSchema, dutyKey, overallSourceState, WORKSPACE_FIXTURES: F, WorkspaceBlockResultSchema, WorkspaceScopeSchema, WorkspaceSeatSchema } = await import('@bizcity/platform/core/workspace/registry');
  const errors: WorkspaceFinding[] = []; let vectors = 0;
  const expect = (ok: boolean, where: string, message: string) => { vectors += 1; if (!ok) errors.push({ level: 'error', code: 'WSK-CONTRACT', where, message }); };
  F.closing.forEach((v, i) => { const got = closingState(v); expect(got.state === v.state && got.signable === v.signable, `closing[${i}]`, `expected ${v.state} / ${v.signable}, got ${got.state} / ${got.signable}`); });
  for (const [k, v] of Object.entries(F.blocks)) expect(WorkspaceBlockResultSchema.safeParse(v).success, `blocks.${k}`, 'the block result is not accepted by the schema');
  expect(!WorkspaceBlockResultSchema.safeParse({ ...F.blocks.sourceFailed, figures: F.blocks.ok.figures }).success, 'blocks', 'a failed block carrying figures must be refused');
  for (const [k, list] of Object.entries(F.seats)) for (const v of list) expect(WorkspaceSeatSchema.safeParse(v).success, `seats.${k}`, 'the seat is not accepted by the schema');
  for (const [k, v] of Object.entries(F.scopes)) expect(WorkspaceScopeSchema.safeParse(v).success, `scopes.${k}`, 'the scope is not accepted by the schema');
  expect(DeskTemplateSchema.safeParse(F.desk).success, 'desk', 'the desk template is not accepted by the schema');
  expect(dutyKey(F.duties.close) === dutyKey(F.duties.sameDutyOtherHolder) && dutyKey(F.duties.close) !== dutyKey(F.duties.otherWarehouse), 'duties', 'duty identity must not depend on the holder and must depend on the place');
  const want = { ready: 'complete', missingSource: 'missing', unknownCount: 'unknown', noSource: 'unknown', mismatch: 'complete', pending: 'complete' } as const;
  for (const [k, v] of Object.entries(F.checks) as [keyof typeof want, (typeof F.checks)[keyof typeof want]][]) { const p = DutyCheckSchema.safeParse(v); expect(p.success && overallSourceState(p.data.sources) === want[k], `checks.${k}`, `expected source state ${want[k]}`); }
  return { vectors, errors };
}

/**
 * Check everything the app has registered: permissions, sources, duties and text exist, and no two desks compete for one seat. Import the app's modules first.
 * `permissions` adds keys that are declared in a manifest but registered elsewhere.
 * @bizcity-role TST
 */
export async function checkWorkspace(opts: { permissions?: readonly string[] } = {}): Promise<WorkspaceCheckReport> {
  const [{ workspaceRegistry }, { isKnownPermission }, { t, isMessageId, LOCALES }, { isKnownRole }, contract] = await Promise.all([import('@bizcity/platform/core/workspace/registry'), import('@bizcity/platform/core/auth'), import('@bizcity/platform/core/i18n'), import('@bizcity/platform/core/roles'), checkContract()]);
  const { desks, sources, duties } = workspaceRegistry(), found: WorkspaceFinding[] = [...contract.errors];
  const add = (level: 'error' | 'note', code: string, where: string, message: string) => { found.push({ level, code, where, message }); };
  const permission = (p: string, where: string) => { if (!isKnownPermission(p) && !opts.permissions?.includes(p)) add('error', 'WSK-PERMISSION', where, `permission "${p}" is not registered`); };
  const text = (id: string, where: string) => { if (!isMessageId(id)) add('error', 'WSK-TEXT', where, `text "${id}" is not declared with defineMessages`); else for (const l of LOCALES) if (t(l, id) === id) add('error', 'WSK-TEXT', where, `text "${id}" has no "${l}" version`); };
  if (!desks.length) add('error', 'WSK-EMPTY', 'registry', 'no desk is registered: import the modules of the app before checking');
  for (const d of desks) {
    text(d.titleKey, d.key);
    for (const r of d.roles) if (!isKnownRole(r)) add('note', 'WSK-ROLE', d.key, `role "${r}" is not a role registered in code: it must be the code of a role the organisation creates`);
    for (const b of d.blocks) {
      const at = `${d.key} / ${b.key}`; text(b.titleKey, at); permission(b.permission, at);
      for (const p of Object.values(b.mask ?? {})) permission(p, at);
      if (b.source && !sources.some((s) => s.key === b.source)) add('error', 'WSK-SOURCE', at, `source "${b.source}" is not registered: the block shows "source missing"`);
      if (b.duty && !duties.some((x) => x.type === b.duty)) add('error', 'WSK-DUTY', at, `duty "${b.duty}" is not registered`);
    }
    for (const o of desks) if (o.key > d.key && o.priority === d.priority && o.places.some((p) => d.places.includes(p)) && o.roles.some((r) => d.roles.includes(r))) add('error', 'WSK-AMBIGUOUS', d.key, `"${o.key}" fits the same role and place with the same priority: neither would open`);
  }
  for (const x of duties) {
    text(x.titleKey, x.type); permission(x.permission, x.type); permission(x.signPermission, x.type); if (x.reopenPermission) permission(x.reopenPermission, x.type); else add('note', 'WSK-REOPEN', x.type, 'no reopenPermission: once signed, nobody can reopen it');
    if (!x.escalateRole) add('note', 'WSK-ESCALATE', x.type, 'no escalateRole: when it is overdue, nobody above hears about it');
    if (x.signPermission === x.permission) add('note', 'WSK-SIGN', x.type, 'the right to see is also the right to sign');
    if (!desks.some((d) => d.blocks.some((b) => b.kind === 'queue' || b.duty === x.type) && d.roles.includes(x.seatRole))) add('error', 'WSK-NO-DESK', x.type, `role "${x.seatRole}" does it, but has no desk with a queue or this closing block`);
  }
  const errors = found.filter((f) => f.level === 'error'), notes = found.filter((f) => f.level === 'note');
  return { ok: !errors.length, errors, notes, checked: { vectors: contract.vectors, desks: desks.length, sources: sources.length, duties: duties.length } };
}

async function run<T>(url: string, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  if (process.env.NODE_ENV === 'production') throw new Error('workspace test helpers are for tests only: NODE_ENV is production');
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { await c.query('BEGIN'); const out = await fn(c); await c.query('COMMIT'); return out; } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { await c.end(); }
}
/**
 * Create a role of the organisation in a test database; `!key` denies. Returns the id used by `giveSeat`.
 * @bizcity-role TST
 */
export async function addSeatRole(url: string, tenantId: string, code: string, permissions: readonly string[]): Promise<string> {
  return run(url, async (c) => {
    const id = String((await c.query("INSERT INTO tenant_roles (tenant_id, code, label, kind, created_by) VALUES ($1, $2, $2, 'job', 'user:0') RETURNING id", [tenantId, code])).rows[0].id);
    for (const p of permissions) await c.query("INSERT INTO tenant_role_rules (tenant_id, tenant_role_id, permission, effect, created_by) VALUES ($1, $2, $3, $4, 'user:0')", [tenantId, id, p.replace(/^!/, ''), p.startsWith('!') ? 'deny' : 'allow']);
    return id;
  });
}
/**
 * Give a person a seat in a test database: a role at one place, for one purpose. Returns the assignment id and the seat id used by the workspace API.
 * @bizcity-role TST
 */
export async function giveSeat(url: string, tenantId: string, userId: string, roleId: string, place: { type: 'tenant' | 'branch' | 'warehouse' | 'org_unit'; id?: string }, opts: { purpose?: 'operate' | 'approve' | 'report' | 'export'; until?: string; amountMax?: number } = {}): Promise<{ assignmentId: string; seat: string }> {
  return run(url, async (c) => {
    const { rows } = await c.query("INSERT INTO user_role_assignments (tenant_id, user_id, tenant_role_id, scope_type, scope_id, purpose, valid_until, amount_max, reason, granted_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'workspace test kit', 'user:0') RETURNING id", [tenantId, userId, roleId, place.type, place.id ?? null, opts.purpose ?? 'operate', opts.until ?? null, opts.amountMax ?? null]);
    return { assignmentId: String(rows[0].id), seat: `tenant:${roleId}@${place.type}${place.id ? `:${place.id}` : ''}` };
  });
}
/**
 * Take a seat away in a test database, as revoking does.
 * @bizcity-role TST
 */
export async function revokeSeat(url: string, assignmentId: string): Promise<void> {
  await run(url, (c) => c.query("UPDATE user_role_assignments SET revoked_at = now(), revoked_by = 'user:0', revoke_reason = 'workspace test kit' WHERE id = $1", [assignmentId]));
}
