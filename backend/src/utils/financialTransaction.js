import pool from "../config/db.js";

export async function financialTransaction(societyId, work) {
  if (!Number.isSafeInteger(societyId) || societyId <= 0) {
    throw Object.assign(new Error("A society ID is required for financial writes"), { status: 400 });
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // All financial writers lock the society before bills, approvals and ledger rows.
    const [societies] = await conn.execute("SELECT id FROM societies WHERE id = ? FOR UPDATE", [societyId]);
    if (!societies.length) throw Object.assign(new Error("Society not found"), { status: 404 });
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) { await conn.rollback(); throw err; }
  finally { conn.release(); }
}
