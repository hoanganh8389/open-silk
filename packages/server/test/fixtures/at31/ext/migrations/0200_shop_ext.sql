-- [2026-12-08 02:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — the extension's own table, after the Distribution's (0100) and the core's (00xx).
CREATE SCHEMA IF NOT EXISTS mod_shop_ext;
CREATE TABLE IF NOT EXISTS mod_shop_ext.order_notes (
  tenant_id bigint NOT NULL REFERENCES public.tenants (id),
  order_id bigint NOT NULL,
  note text NOT NULL,
  PRIMARY KEY (tenant_id, order_id)
);
ALTER TABLE mod_shop_ext.order_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE mod_shop_ext.order_notes FORCE ROW LEVEL SECURITY;
CREATE POLICY order_notes_tenant ON mod_shop_ext.order_notes USING (public.bizcity_tenant_visible(tenant_id)) WITH CHECK (public.bizcity_tenant_visible(tenant_id));
