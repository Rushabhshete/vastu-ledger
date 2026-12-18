import { beforeEach, afterAll, describe, it, expect, vi } from "vitest";
import crypto from "node:crypto";
import request from "supertest";
vi.mock("../config/db.js", () => ({ default: { getConnection: vi.fn(), execute: vi.fn() } }));
vi.mock("../models/billingModel.js", () => ({ findBillById: vi.fn(), insertUpiReconciliation: vi.fn() }));
vi.mock("../models/upiPaymentSessionModel.js", () => ({ findSessionByRef: vi.fn() }));
import pool from "../config/db.js";
import * as bills from "../models/billingModel.js";
import * as sessions from "../models/upiPaymentSessionModel.js";
import { confirmPaymentSession, processGatewayWebhook, verifyWebhookSignature } from "../services/upiGatewayService.js";
import app from "../app.js";
vi.mock("../services/notificationService.js", () => ({ notifyUpiSubmitted: vi.fn() }));
vi.mock("../services/whatsappService.js", () => ({ sendReceiptNotification: vi.fn() }));
const oldSecret = process.env.GATEWAY_WEBHOOK_SECRET;
const secret = crypto.randomBytes(32).toString("hex");
const payload = { referenceId: "VL-TEST", utr: "123456789012", amount: 7500, status: "SUCCESS" };
const sign = raw => crypto.createHmac("sha256", secret).update(raw).digest("hex");
const callback = (changes = {}) => {
  const rawBody = Buffer.from(JSON.stringify({ ...payload, ...changes }));
  return processGatewayWebhook({ rawBody, signature: sign(rawBody) });
};
let conn, session, bill, reconciliation;
beforeEach(() => {
  vi.clearAllMocks();
  process.env.GATEWAY_WEBHOOK_SECRET = secret;
  session = { reference_id: "VL-TEST", society_id: 1, bill_id: 10, amount: "7500.00", status: "PENDING", expires_at: new Date(Date.now() + 60000) };
  bill = { id: 10, flat_id: 5, total_amount: "7500.00", status: "PENDING" };
  reconciliation = null;
  conn = { beginTransaction: vi.fn(), commit: vi.fn(), rollback: vi.fn(), release: vi.fn(), execute: vi.fn(async sql => {
    if (sql.startsWith("SELECT * FROM upi_payment_sessions")) return [[session]];
    if (sql.startsWith("SELECT * FROM maintenance_bills")) return [[bill]];
    if (sql.startsWith("SELECT * FROM upi_reconciliations")) return [reconciliation ? [reconciliation] : []];
    if (sql.includes("FROM ledger_transactions")) return [[]];
    return [{ insertId: 30, affectedRows: 1 }];
  }) };
  pool.getConnection.mockResolvedValue(conn);
  sessions.findSessionByRef.mockResolvedValue(session);
  bills.findBillById.mockResolvedValue(bill);
  bills.insertUpiReconciliation.mockResolvedValue(20);
});
afterAll(() => {
  if (oldSecret === undefined) delete process.env.GATEWAY_WEBHOOK_SECRET;
  else process.env.GATEWAY_WEBHOOK_SECRET = oldSecret;
});
describe("UPI settlement security", () => {
  it("records resident claims as SUBMITTED without settlement writes", async () => {
    const result = await confirmPaymentSession({ referenceId: "VL-TEST", utr: payload.utr, societyId: 1, user: { id: 2, role: "RESIDENT", flatId: 5 } });
    expect(result.status).toBe("SUBMITTED");
    expect(bills.insertUpiReconciliation).toHaveBeenCalledWith(expect.objectContaining({ amount: 7500, submittedBy: 2 }));
    expect(pool.getConnection).not.toHaveBeenCalled();
  });
  it("rejects claims for another resident's bill", async () => {
    await expect(confirmPaymentSession({ referenceId: "VL-TEST", utr: payload.utr, societyId: 1, user: { id: 2, role: "RESIDENT", flatId: 6 } })).rejects.toMatchObject({ status: 403 });
    expect(bills.insertUpiReconciliation).not.toHaveBeenCalled();
  });
  it("rejects unsigned callbacks before accessing the database", async () => {
    await expect(processGatewayWebhook({ rawBody: Buffer.from(JSON.stringify(payload)) })).rejects.toMatchObject({ status: 401 });
    expect(pool.getConnection).not.toHaveBeenCalled();
  });
  it("disables callbacks if the dedicated secret is missing", async () => {
    delete process.env.GATEWAY_WEBHOOK_SECRET;
    await expect(callback()).rejects.toMatchObject({ status: 503 });
    expect(pool.getConnection).not.toHaveBeenCalled();
  });
  it.each(["bad", "0".repeat(64), "a".repeat(63), "x".repeat(64)])("safely rejects invalid signatures (%s)", signature => {
    expect(verifyWebhookSignature({ rawBody: Buffer.from("{}"), signature, secret })).toBe(false);
  });
  it("authenticates the exact HTTP body including whitespace", async () => {
    const raw = JSON.stringify(payload, null, 2);
    const res = await request(app).post("/api/billing/upi/webhook").set("Content-Type", "application/json").set("X-Webhook-Signature", sign(raw)).send(raw);
    expect(res.status).toBe(200);
    expect(res.body.data.processed).toBe(true);
    const changed = await request(app).post("/api/billing/upi/webhook").set("Content-Type", "application/json").set("X-Webhook-Signature", sign(raw)).send(JSON.stringify(payload));
    expect(changed.status).toBe(401);
  });
  it.each([0, -1, 1, "NaN", "Infinity", "7500.001", null])("rejects invalid or mismatched callback amounts (%j)", async amount => {
    await expect(callback({ amount })).rejects.toHaveProperty("status");
    expect(conn.commit).not.toHaveBeenCalled();
    expect(conn.execute.mock.calls.filter(([sql]) => sql.startsWith("UPDATE") || sql.startsWith("INSERT"))).toHaveLength(0);
  });
  it("does not assume a missing status is SUCCESS", async () => {
    expect(await callback({ status: undefined })).toMatchObject({ processed: false });
    expect(pool.getConnection).not.toHaveBeenCalled();
  });
  it("settles the bill, reconciliation, session and real ledger append on one connection", async () => {
    expect(await callback()).toMatchObject({ processed: true, amount: 7500 });
    expect(conn.commit).toHaveBeenCalledTimes(1);
    expect(conn.rollback).not.toHaveBeenCalled();
    expect(pool.getConnection).toHaveBeenCalledTimes(1);
    expect(conn.execute.mock.calls.some(([sql]) => sql.includes("INSERT INTO ledger_transactions"))).toBe(true);
  });
  it("rolls back all settlement changes if ledger persistence fails", async () => {
    const execute = conn.execute.getMockImplementation();
    conn.execute.mockImplementation(async (sql, args) => {
      if (sql.includes("INSERT INTO ledger_transactions")) throw new Error("ledger unavailable");
      return execute(sql, args);
    });
    await expect(callback()).rejects.toThrow("ledger unavailable");
    expect(conn.rollback).toHaveBeenCalledTimes(1);
    expect(conn.commit).not.toHaveBeenCalled();
    expect(conn.release).toHaveBeenCalledTimes(1);
  });
  it("treats a repeated signed settlement as idempotent", async () => {
    session.status = "SUCCESS"; session.utr = payload.utr; bill.status = "PAID";
    expect(await callback()).toMatchObject({ alreadyProcessed: true });
    expect(conn.execute.mock.calls.some(([sql]) => sql.startsWith("INSERT") || sql.startsWith("UPDATE"))).toBe(false);
  });
  it("rejects a second payment for an already paid bill", async () => {
    bill.status = "PAID";
    await expect(callback()).rejects.toMatchObject({ status: 409 });
    expect(conn.rollback).toHaveBeenCalled();
  });
  it("verifies an existing submitted UTR instead of inserting a duplicate", async () => {
    reconciliation = { id: 22, society_id: 1, bill_id: 10, status: "SUBMITTED", amount: 7500 };
    expect(await callback()).toMatchObject({ processed: true });
    expect(conn.execute.mock.calls.some(([sql]) => sql.startsWith("INSERT INTO upi_reconciliations"))).toBe(false);
  });
});
