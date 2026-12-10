// Bảng ghép mã NCC ↔ mặt hàng và trạng thái danh mục: không phải bước vòng đời vật phẩm (AC-3 phải bỏ qua).
export const ngung = (db, id) => db.query(`UPDATE supplier_items SET status = 'inactive', updated_at = now() WHERE id = $1`, [id]);
export const ngungKy = (db, id) => db.updateTable('supplier_items').set({ status: 'inactive' }).where('id', '=', id).execute();
export const ghep = (db, id, s) => db.updateTable('app.supplier_item_map').set({ status: s }).where('id', '=', id).execute();
export const khoiPhuc = (db, id) => db.query(`UPDATE items SET status = 'active' WHERE id = $1 AND deleted_at IS NOT NULL`, [id]);
export const anDi = (db, id) => db.updateTable('cc_items').set({ status: 'archived' }).where('id', '=', id).execute();
