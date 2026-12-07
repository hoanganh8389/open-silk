{
  "contract": "bizcity_module@1",
  "id": "__ID__",
  "key": "__KEY__",
  "kind": "module",
  "version": "0.1.0",
  "label": __LABEL_JSON__,
  "description": __DESCRIPTION_JSON__,
  "owners": [__OWNER_JSON__],
  "standard": "^1.0",
  "requires": { "capabilities": [] },
  "actions": [
    "__KEY__.item.list",
    "__KEY__.item.export",
    "__KEY__.item.export-start",
    "__KEY__.item.get",
    "__KEY__.item.activities",
    "__KEY__.item.note",
    "__KEY__.item.create",
    "__KEY__.item.update",
    "__KEY__.item.archive",
    "__KEY__.item.import",
    "__KEY__.item.import-start",
    "__KEY__.item.import-template"
  ],
  "data": { "schema": "__SCHEMA__", "tables": ["items"] }
}
