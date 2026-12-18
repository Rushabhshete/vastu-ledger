import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
vi.mock("../config/db.js", () => ({ default: { query: vi.fn(), execute: vi.fn(), getConnection: vi.fn() } }));
import pool from "../config/db.js";
import security from "../config/security.js";
import app from "../app.js";
import { createTenantUser, updateTenantUser, removeTenantUser } from "../models/userModel.js";
import { updateUserSchema } from "../controllers/adminController.js";
let membership, conn, target, targetMemberships, flatExists;
const token = (role = "ADMIN", isSuperadmin = false) => jwt.sign({ sub: 1, role, flatId: 99, isSuperadmin }, security.jwt.accessSecret, { expiresIn: "15m" });
const api = (method, path, role = "ADMIN") => request(app)[method](path).set("Authorization", `Bearer ${token(role)}`).set("X-Society-Id", "2");
beforeEach(() => {
  vi.clearAllMocks();
  membership = { society_id: 2, society_name: "Society Two", status: "ACTIVE", is_active: 1, is_superadmin: 0, role: "RESIDENT", flat_id: 20 };
  target = { id: 7, email: "member@example.test", full_name: "Member", is_active: 1, is_superadmin: 0, role: "RESIDENT", flat_id: 20 };
  targetMemberships = [{ society_id: 2 }]; flatExists = true;
  pool.query.mockImplementation(async (_sql, args) => [args[1] === 2 ? [membership] : []]);
  pool.execute.mockResolvedValue([[]]);
  conn = { beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn(), execute: vi.fn(async sql => {
    if (sql.includes("FROM users u JOIN society_memberships")) return [target ? [target] : []];
    if (sql.includes("SELECT society_id FROM society_memberships")) return [targetMemberships];
    if (sql.includes("SELECT id FROM flats")) return [flatExists ? [{ id: 20 }] : []];
    return [{ insertId: 7, affectedRows: 1 }];
  }) };
  pool.getConnection.mockResolvedValue(conn);
});
describe("Tenant boundaries through HTTP", () => {
  it("denies a global ADMIN whose selected membership is RESIDENT", async () => {
    const res = await api("get", "/api/admin/users");
    expect(res.status).toBe(403);
    expect(pool.execute).not.toHaveBeenCalled();
  });
  it("allows a global RESIDENT whose selected membership is ADMIN", async () => {
    membership.role = "ADMIN";
    expect((await api("get", "/api/admin/users", "RESIDENT")).status).toBe(200);
    expect(pool.execute.mock.calls[0][1]).toEqual([2]);
  });
  it("does not treat an entity id as a society id", async () => {
    expect((await api("get", "/api/billing/999/late-fee")).status).not.toBe(403);
    expect(pool.query.mock.calls[0][1]).toEqual([1, 2]);
  });
  it("rejects a foreign society URL even with an authorized header", async () => {
    const res = await api("put", "/api/societies/3").send({ name: "Changed" });
    expect(res.status).toBe(400);
    expect(pool.query).not.toHaveBeenCalled();
  });
  it("rejects a foreign society without falling back to any membership", async () => {
    const res = await request(app).put("/api/societies/3").set("Authorization", `Bearer ${token()}`).send({ name: "Changed" });
    expect(res.status).toBe(403);
    expect(pool.query).toHaveBeenCalledTimes(1);
    expect(pool.execute).not.toHaveBeenCalled();
  });
  it("rejects a conflicting query tenant", async () => {
    expect((await api("get", "/api/admin/users?society_id=3")).status).toBe(400);
  });
  it.each(["0", "-1", "1.5", "abc", "9007199254740992"])("rejects malformed tenant %s", async id => {
    const res = await request(app).get("/api/admin/users").set("Authorization", `Bearer ${token()}`).set("X-Society-Id", id);
    expect(res.status).toBe(400);
    expect(pool.query).not.toHaveBeenCalled();
  });
  it("requires an explicit tenant for tenant APIs", async () => {
    const res = await request(app).get("/api/admin/users").set("Authorization", `Bearer ${token()}`);
    expect(res.status).toBe(400);
  });
  it("rejects suspended societies", async () => {
    membership.status = "SUSPENDED";
    expect((await api("get", "/api/admin/users")).status).toBe(403);
  });
  it("rejects inactive users even with an unexpired token", async () => {
    membership.is_active = 0;
    expect((await api("get", "/api/admin/users")).status).toBe(403);
  });
  it("uses the database superadmin flag rather than a stale token claim", async () => {
    const res = await request(app).get("/api/admin/users").set("Authorization", `Bearer ${token("ADMIN", true)}`).set("X-Society-Id", "2");
    expect(res.status).toBe(403);
  });
  it("permits a real superadmin within an existing society", async () => {
    membership.is_superadmin = 1;
    expect((await api("get", "/api/admin/users")).status).toBe(200);
  });
  it("uses the selected membership flat for resident bills", async () => {
    expect((await api("get", "/api/billing/my-bills")).status).toBe(200);
    expect(pool.execute.mock.calls[0][1]).toEqual([20, 2]);
  });
  it("does not fall back to the global flat when membership flat is null", async () => {
    membership.flat_id = null;
    expect((await api("get", "/api/billing/my-bills")).status).toBe(400);
    expect(pool.execute).not.toHaveBeenCalled();
  });
  it("returns 404 when editing a user outside this society", async () => {
    membership.role = "ADMIN"; target = null;
    const res = await api("put", "/api/admin/users/7").send({ role: "ADMIN" });
    expect(res.status).toBe(404);
    expect(conn.execute.mock.calls.some(([sql]) => sql.startsWith("UPDATE"))).toBe(false);
  });
});
describe("Membership persistence", () => {
  it("preserves the assigned flat in partial edits", () => {
    expect(updateUserSchema.parse({ role: "COMMITTEE" }).flatId).toBeUndefined();
  });
  it("updates role and flat only in the selected membership", async () => {
    targetMemberships = [{ society_id: 2 }, { society_id: 3 }];
    await updateTenantUser(7, 2, { role: "TREASURER", flatId: 20 });
    expect(conn.execute).toHaveBeenCalledWith(expect.stringContaining("WHERE user_id = ? AND society_id = ?"), ["TREASURER", 20, 7, 2]);
    expect(conn.execute.mock.calls.some(([sql]) => sql.startsWith("UPDATE users"))).toBe(false);
  });
  it("rejects cross-society flat assignments", async () => {
    flatExists = false;
    await expect(updateTenantUser(7, 2, { flatId: 999 })).rejects.toMatchObject({ status: 400 });
    expect(conn.rollback).toHaveBeenCalled();
    expect(conn.commit).not.toHaveBeenCalled();
  });
  it("blocks global profile changes for a shared account by a society admin", async () => {
    targetMemberships = [{ society_id: 2 }, { society_id: 3 }];
    await expect(updateTenantUser(7, 2, { fullName: "Changed" })).rejects.toMatchObject({ status: 403 });
    expect(conn.execute.mock.calls.some(([sql]) => sql.startsWith("UPDATE"))).toBe(false);
  });
  it("removes only this membership and preserves the global account", async () => {
    await removeTenantUser(7, 2);
    expect(conn.execute).toHaveBeenCalledWith("DELETE FROM society_memberships WHERE user_id = ? AND society_id = ?", [7, 2]);
    expect(conn.execute.mock.calls.some(([sql]) => sql.startsWith("DELETE FROM users"))).toBe(false);
  });
  it("rejects removal of a user outside this society", async () => {
    target = null;
    await expect(removeTenantUser(7, 2)).rejects.toMatchObject({ status: 404 });
    expect(conn.execute.mock.calls.some(([sql]) => sql.startsWith("DELETE"))).toBe(false);
  });
  it("creates user and membership atomically", async () => {
    await createTenantUser({ societyId: 2, email: "new@example.test", passwordHash: "hash", fullName: "New", role: "RESIDENT", flatId: 20 });
    expect(conn.execute).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO society_memberships"), [2, 7, "RESIDENT", 20]);
    expect(conn.commit).toHaveBeenCalledTimes(1);
  });
  it("rolls back user creation if membership persistence fails", async () => {
    const execute = conn.execute.getMockImplementation();
    conn.execute.mockImplementation((sql, args) => {
      if (sql.startsWith("INSERT INTO society_memberships")) throw new Error("membership unavailable");
      return execute(sql, args);
    });
    await expect(createTenantUser({ societyId: 2, email: "new@example.test", passwordHash: "hash", fullName: "New", role: "RESIDENT" })).rejects.toThrow("membership unavailable");
    expect(conn.rollback).toHaveBeenCalledTimes(1);
    expect(conn.commit).not.toHaveBeenCalled();
  });
});

import { resolveTenantUser } from "../../../frontend/src/utils/tenantIdentity.js";
describe("Frontend membership identity", () => {
  const account = { id: 1, role: "ADMIN", flatId: 99, societies: [
    { id: 1, role: "ADMIN", flat_id: null }, { id: 2, role: "RESIDENT", flat_id: 20 },
  ] };
  it("changes UI role and unit together when switching societies", () => {
    expect(resolveTenantUser(account, 1)).toMatchObject({ role: "ADMIN", flatId: null });
    expect(resolveTenantUser(account, 2)).toMatchObject({ role: "RESIDENT", flatId: 20 });
  });
  it("does not reuse global privileges for an unknown society", () => {
    expect(resolveTenantUser(account, 3)).toMatchObject({ role: null, flatId: null });
  });
  it("keeps platform owner capabilities separate from membership roles", () => {
    expect(resolveTenantUser({ ...account, isSuperadmin: true }, 2).role).toBe("ADMIN");
  });
  it("clears identity on logout", () => expect(resolveTenantUser(null, 2)).toBeNull());
});
