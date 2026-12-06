export const sold = (db, id) => db.query(`UPDATE app_items SET status = 'sold' WHERE id = $1`, [id]);
