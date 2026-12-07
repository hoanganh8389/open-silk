// [2026-12-03 10:42 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 3 (Trust Engine DB Doctor DB-01 / DB-02, TE-AT-08) — ảnh chụp lược đồ theo từng mục trên Postgres thật:
//   hai lược đồ giống hệt ⇒ không khác, cùng dấu vân; đổi MẶC ĐỊNH · độ chính xác kiểu · điều kiện chỉ mục · thân trigger · thân chính sách RLS · FORCE · view
//   ⇒ báo ĐÚNG mục (cùng tên, khác định nghĩa) — những thứ S-1 cũ (một mã băm) và kiem-luoc-do cũ (cột · ràng buộc · tên trigger · cờ RLS) không chỉ ra / không thấy.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_schema_snapshot');
const S = await import('../dist/db/schema-snapshot.js');
let c;
after(async () => { await c?.end(); });

const ddl = (s, v = {}) => `
  CREATE SCHEMA ${s};
  CREATE TABLE ${s}.hang (tenant_id bigint NOT NULL, id bigint PRIMARY KEY, ten text NOT NULL, gia numeric(${v.p ?? '18,2'}) NOT NULL DEFAULT ${v.def ?? '0'}, xoa boolean NOT NULL DEFAULT false);
  CREATE INDEX hang_con ON ${s}.hang (ten) WHERE ${v.idx ?? 'NOT xoa'};
  CREATE FUNCTION ${s}.chan() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RETURN NEW; END $f$;
  CREATE TRIGGER hang_chan BEFORE ${v.trg ?? 'UPDATE'} ON ${s}.hang FOR EACH ROW EXECUTE FUNCTION ${s}.chan();
  ALTER TABLE ${s}.hang ENABLE ROW LEVEL SECURITY; ${v.force === false ? '' : `ALTER TABLE ${s}.hang FORCE ROW LEVEL SECURITY;`}
  CREATE POLICY hang_dv ON ${s}.hang USING (${v.pol ?? "tenant_id = current_setting('app.tenant')::bigint"});
  CREATE VIEW ${s}.hang_con_ban AS SELECT id, ten FROM ${s}.hang WHERE ${v.view ?? 'NOT xoa'};`;

test('TE-AT-08: hai lược đồ giống ⇒ không khác + cùng dấu vân; đổi mặc định / độ chính xác / chỉ mục / trigger / chính sách / FORCE / view ⇒ báo đúng từng mục', { skip }, async () => {
  c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query(ddl('goc') + ddl('giong') + ddl('lech', { def: '1', p: '18,4', idx: 'gia > 0', trg: 'INSERT', pol: 'true', force: false, view: 'true' }));
  const [goc, giong, lech] = await Promise.all(['goc', 'giong', 'lech'].map((s) => S.schemaSnapshot(c, { schema: s })));
  assert.ok(goc.length >= 10, `chụp đủ loại mục (${goc.length})`);
  assert.deepEqual(new Set(goc.map((i) => i.kind)), new Set(['column', 'constraint', 'index', 'trigger', 'policy', 'rls', 'view']));
  assert.deepEqual(S.diffSchemas(goc, giong), { onlyA: [], onlyB: [], changed: [] });
  assert.equal(S.schemaFingerprint(goc), S.schemaFingerprint(giong), 'cùng dấu vân (tên lược đồ không lọt vào định nghĩa so sánh của bảng)');

  const d = S.diffSchemas(goc, lech);
  assert.deepEqual([d.onlyA, d.onlyB], [[], []], 'cùng tên mọi mục — chỉ khác định nghĩa');
  const keys = d.changed.map((x) => x.key).sort();
  assert.deepEqual(keys, ['column hang gia', 'index hang hang_con', 'policy hang hang_dv', 'rls hang rls', 'trigger hang hang_chan', 'view hang_con_ban hang_con_ban'].sort());
  const gia = d.changed.find((x) => x.key === 'column hang gia');
  assert.match(gia.a, /numeric\(18,2\) not null default 0/); assert.match(gia.b, /numeric\(18,4\) not null default 1/);
  assert.match(d.changed.find((x) => x.key === 'rls hang rls').b, /on\/no-force/);
  assert.notEqual(S.schemaFingerprint(goc), S.schemaFingerprint(lech));
  assert.match(S.itemFingerprint({ def: gia.b }), /^[0-9a-f]{12}$/);
  assert.notEqual(S.itemFingerprint({ def: gia.a }), S.itemFingerprint({ def: gia.b }), 'dấu vân mục khác khi định nghĩa khác');

  const chiBang = await S.schemaSnapshot(c, { schema: 'goc', tables: ['hang'] });
  assert.ok(chiBang.every((i) => i.table === 'hang'), 'lọc theo bảng');
});
