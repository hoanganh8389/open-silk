// Ghi thẳng trạng thái mặt hàng bằng THAM SỐ (không chứng minh được là trạng thái danh mục) và người giữ tài sản: AC-3 phải bắt.
export const doiTrangThai = (db, id, s) => db.query(`UPDATE items SET status = $2 WHERE id = $1`, [id, s]);
export const giao = (db, id, u) => db.updateTable('assets').set({ holder_id: u }).where('id', '=', id).execute();
export const ngung = (db, id) => db.query(`UPDATE supplier_items SET status = 'inactive' WHERE id = $1`, [id]);
