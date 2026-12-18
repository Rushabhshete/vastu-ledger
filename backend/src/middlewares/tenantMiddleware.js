import pool from "../config/db.js";

/** Bind authorization and every downstream role/flat check to one explicit tenant. */
export default async function requireTenant(req, _res, next) {
  try {
    if (!req.user) throw Object.assign(new Error("Authentication required"), { status: 401 });
    const requested = [req.params.societyId, req.headers["x-society-id"], req.query.society_id]
      .filter(value => value !== undefined);
    if (!requested.length || requested.some(value => typeof value !== "string" || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))) {
      throw Object.assign(new Error("A valid society ID is required"), { status: 400 });
    }
    const societyId = Number(requested[0]);
    if (requested.some(value => Number(value) !== societyId)) {
      throw Object.assign(new Error("Conflicting society IDs"), { status: 400 });
    }
    const [rows] = await pool.query(
      `SELECT s.id AS society_id, s.name AS society_name, s.status,
              u.is_superadmin, u.is_active, sm.role, sm.flat_id
       FROM societies s JOIN users u ON u.id = ?
       LEFT JOIN society_memberships sm ON sm.user_id = u.id AND sm.society_id = s.id
       WHERE s.id = ?`, [req.user.id, societyId]);
    const member = rows[0];
    if (!member || !member.is_active || (!member.is_superadmin && !member.role)) {
      throw Object.assign(new Error("Forbidden: no membership in this society"), { status: 403, title: "Forbidden" });
    }
    if (member.status === "SUSPENDED" && !member.is_superadmin) {
      throw Object.assign(new Error("This society is suspended"), { status: 403, title: "Forbidden" });
    }
    req.societyId = societyId;
    req.societyRole = member.is_superadmin ? "ADMIN" : member.role;
    req.flatId = member.flat_id ?? null;
    req.societyName = member.society_name;
    // Legacy controllers read req.user: replace global JWT claims with current membership.
    req.user = { ...req.user, role: req.societyRole, flatId: req.flatId,
      isSuperadmin: Boolean(member.is_superadmin) };
    next();
  } catch (err) { next(err); }
}
