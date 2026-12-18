import pool from "../config/db.js";

export async function findByEmail(email) {
  const [rows] = await pool.execute("SELECT * FROM users WHERE email = ?", [email]);
  const user = rows[0] || null;
  // If is_active column exists and user is marked inactive (0/false), reject
  if (user && user.is_active !== undefined && (user.is_active === 0 || user.is_active === false)) {
    return null;
  }
  return user;
}

export async function findById(id) {
  const [rows] = await pool.execute("SELECT * FROM users WHERE id = ?", [id]);
  const user = rows[0] || null;
  if (user && user.is_active !== undefined && (user.is_active === 0 || user.is_active === false)) {
    return null;
  }
  return user;
}

export async function createUser({ email, passwordHash, fullName, role, flatId }) {
  const [result] = await pool.execute(
    "INSERT INTO users (email, password_hash, full_name, role, flat_id) VALUES (?, ?, ?, ?, ?)",
    [email, passwordHash, fullName, role, flatId || null]
  );
  return result.insertId;
}

export async function updateUser(id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = keys.map((k) => `\`${k}\` = ?`).join(", ");
  const vals = keys.map((k) => fields[k]);
  await pool.execute(`UPDATE users SET ${sets} WHERE id = ?`, [...vals, id]);
}

export async function listUsers(societyId, includeSuperadmin = false) {
  if (!societyId) throw Object.assign(new Error("Society ID required"), { status: 400 });
  const [rows] = await pool.execute(
    `SELECT u.id, u.email, u.full_name, sm.role, sm.flat_id, u.is_active, u.is_superadmin, u.created_at
     FROM society_memberships sm JOIN users u ON u.id = sm.user_id
     WHERE sm.society_id = ? ${includeSuperadmin ? "" : "AND u.is_superadmin = FALSE"}
     ORDER BY u.id`, [societyId]);
  return rows.map(user => ({ ...user, is_superadmin: Boolean(user.is_superadmin) }));
}

export async function deleteUser(id) {
  // Hard guard: NEVER delete superadmin under any circumstances
  await pool.execute("DELETE FROM users WHERE id = ? AND is_superadmin = FALSE", [id]);
}

const tenantError = (message, status = 403) => Object.assign(new Error(message), { status });

async function validateTenantFlat(conn, flatId, societyId) {
  if (flatId == null) return;
  const [flats] = await conn.execute("SELECT id FROM flats WHERE id = ? AND society_id = ? FOR UPDATE", [flatId, societyId]);
  if (!flats.length) throw tenantError("Flat does not belong to this society", 400);
}

export async function createTenantUser({ societyId, email, passwordHash, fullName, role, flatId }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await validateTenantFlat(conn, flatId, societyId);
    const [result] = await conn.execute(
      "INSERT INTO users (email, password_hash, full_name, role, flat_id) VALUES (?, ?, ?, ?, ?)",
      [email, passwordHash, fullName, role, flatId ?? null]);
    await conn.execute("INSERT INTO society_memberships (society_id, user_id, role, flat_id) VALUES (?, ?, ?, ?)",
      [societyId, result.insertId, role, flatId ?? null]);
    await conn.commit();
    return result.insertId;
  } catch (err) { await conn.rollback(); if (err.code === "ER_DUP_ENTRY") throw tenantError("Email already registered", 409); throw err; }
  finally { conn.release(); }
}

async function getLockedMember(conn, id, societyId) {
  const [rows] = await conn.execute(
    `SELECT u.id, u.email, u.full_name, u.is_active, u.is_superadmin, sm.role, sm.flat_id
     FROM users u JOIN society_memberships sm ON sm.user_id = u.id
     WHERE u.id = ? AND sm.society_id = ? FOR UPDATE`, [id, societyId]);
  if (!rows.length) throw tenantError("User not found in this society", 404);
  if (rows[0].is_superadmin) throw tenantError("Platform owner accounts cannot be changed here");
  return rows[0];
}

export async function updateTenantUser(id, societyId, fields, isSuperadmin = false) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const member = await getLockedMember(conn, id, societyId);
    if (fields.flatId !== undefined) await validateTenantFlat(conn, fields.flatId, societyId);
    const profileChanged = (fields.fullName !== undefined && fields.fullName !== member.full_name) ||
      (fields.isActive !== undefined && Boolean(fields.isActive) !== Boolean(member.is_active));
    if (profileChanged && !isSuperadmin) {
      const [memberships] = await conn.execute("SELECT society_id FROM society_memberships WHERE user_id = ?", [id]);
      if (memberships.length > 1) throw tenantError("Only Platform SuperAdmin can change a profile shared by several societies");
    }
    await conn.execute("UPDATE society_memberships SET role = ?, flat_id = ? WHERE user_id = ? AND society_id = ?",
      [fields.role ?? member.role, fields.flatId === undefined ? member.flat_id : fields.flatId, id, societyId]);
    if (fields.fullName !== undefined) await conn.execute("UPDATE users SET full_name = ? WHERE id = ?", [fields.fullName, id]);
    if (fields.isActive !== undefined) await conn.execute("UPDATE users SET is_active = ? WHERE id = ?", [fields.isActive, id]);
    await conn.commit();
    return { ...member, full_name: fields.fullName ?? member.full_name, role: fields.role ?? member.role,
      flat_id: fields.flatId === undefined ? member.flat_id : fields.flatId, is_active: fields.isActive ?? member.is_active };
  } catch (err) { await conn.rollback(); throw err; } finally { conn.release(); }
}

export async function removeTenantUser(id, societyId, isSuperadmin = false) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const member = await getLockedMember(conn, id, societyId);
    if (member.role === "ADMIN" && !isSuperadmin) throw tenantError("Only Platform SuperAdmin can remove an Administrator");
    // Remove tenant access while retaining the global account and its financial history.
    await conn.execute("DELETE FROM society_memberships WHERE user_id = ? AND society_id = ?", [id, societyId]);
    await conn.commit();
  } catch (err) { await conn.rollback(); throw err; } finally { conn.release(); }
}
