-- [2026-12-08 09:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 — the extension's own schema. It only ADDS attributes next to the core's items:
--   one row per (tenant, item code); the core's tables are referenced, never altered.
--   Numbered 0100+: the runner orders core and app migrations together by file name, core uses 00xx.
CREATE SCHEMA IF NOT EXISTS mod_computer_specs;
CREATE TABLE IF NOT EXISTS mod_computer_specs.item_specs (
  tenant_id bigint NOT NULL REFERENCES public.tenants (id),
  item_code text NOT NULL,
  cpu text,
  ram_gb integer CHECK (ram_gb > 0),
  ssd_gb integer CHECK (ssd_gb > 0),
  serial_tracking boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tenant_id, item_code)
);
ALTER TABLE mod_computer_specs.item_specs ENABLE ROW LEVEL SECURITY;
ALTER TABLE mod_computer_specs.item_specs FORCE ROW LEVEL SECURITY;
CREATE POLICY item_specs_tenant ON mod_computer_specs.item_specs USING (public.bizcity_tenant_visible(tenant_id)) WITH CHECK (public.bizcity_tenant_visible(tenant_id));
