import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../config/db.js", () => ({ default: { getConnection: vi.fn() } }));
vi.mock("../models/configModel.js", () => ({ get: vi.fn(async () => "15000") }));
vi.mock("../services/notificationService.js", () => ({ notifyExpenseRequiresApproval: vi.fn(), notifyPaymentVerified: vi.fn(), notifyUpiSubmitted: vi.fn() }));
import pool from "../config/db.js";
import { approveExpense, rejectExpense, logExpense } from "../services/ledgerService.js";
import { verifyAndReconcile, batchReconcileBankStatement } from "../services/reconciliationService.js";
import { notifyExpenseRequiresApproval, notifyPaymentVerified } from "../services/notificationService.js";

// Transactional test double: changes publish only at commit, and society locks serialize callers.
let state, chain, connections, failOn;
beforeEach(() => {
  vi.clearAllMocks(); chain = Promise.resolve(); connections = []; failOn = "";
  state = { expenses: [{ id: 10, society_id: 2, created_by: 7, amount: 20000, status: "PENDING_APPROVAL", vendor_name: "Vendor", expense_category: "AMC" }],
    bills: [{ id: 20, society_id: 2, status: "PENDING", total_amount: 7500 }],
    recs: [{ id: 30, society_id: 2, bill_id: 20, amount: 7500, utr: "123456789012", submitted_by: 8, status: "SUBMITTED" }], ledger: [] };
  pool.getConnection.mockImplementation(async () => {
    let draft, releaseLock;
    const conn = {
      beginTransaction: vi.fn(),
      commit: vi.fn(async () => { state = draft; releaseLock?.(); }),
      rollback: vi.fn(async () => releaseLock?.()), release: vi.fn(),
      execute: vi.fn(async (sql, args) => {
        if (failOn && sql.includes(failOn)) throw new Error("simulated persistence failure");
        if (sql.startsWith("SELECT id FROM societies")) {
          if (!draft) {
            const previous = chain;
            chain = new Promise(resolve => { releaseLock = resolve; });
            await previous; draft = structuredClone(state);
          }
          return [[{ id: 2 }]];
        }
        if (sql.startsWith("SELECT * FROM vendor_expenses")) return [draft.expenses.filter(e => e.id === args[0] && e.society_id === args[1])];
        if (sql.startsWith("SELECT * FROM upi_reconciliations")) return [draft.recs.filter(e => e.id === args[0] && e.society_id === args[1])];
        if (sql.startsWith("SELECT * FROM maintenance_bills")) return [draft.bills.filter(e => e.id === args[0] && e.society_id === args[1])];
        if (sql.includes("SELECT id, row_hash, balance_after FROM ledger_transactions")) return [draft.ledger.slice(-1)];
        if (sql.includes("INSERT INTO ledger_transactions")) {
          const id = draft.ledger.length + 1;
          draft.ledger.push({ id, amount: args[6], balance_after: args[7], row_hash: args[9] });
          return [{ insertId: id }];
        }
        if (sql.startsWith("UPDATE ledger_transactions")) draft.ledger.find(e => e.id === args[1]).row_hash = args[0];
        if (sql.startsWith("UPDATE vendor_expenses")) Object.assign(draft.expenses.find(e => e.id === args[3]), { status: args[0], approved_by: args[1] });
        if (sql.startsWith("UPDATE maintenance_bills")) draft.bills.find(e => e.id === args[0]).status = "PAID";
        if (sql.startsWith("UPDATE upi_reconciliations")) draft.recs.find(e => e.id === args[1]).status = "VERIFIED";
        if (sql.includes("INSERT INTO vendor_expenses")) {
          draft.expenses.push({ id: 11, society_id: args[0], amount: args[4], status: args[8] }); return [{ insertId: 11 }];
        }
        if (sql.startsWith("INSERT INTO upi_reconciliations")) {
          draft.recs.push({ id: 31, society_id: args[0], bill_id: args[1], utr: args[2], amount: args[3], status: "SUBMITTED" }); return [{ insertId: 31 }];
        }
        return [{ affectedRows: 1 }];
      }),
    };
    connections.push(conn); return conn;
  });
});
const unchanged = snapshot => expect(state).toEqual(snapshot);

describe("Expense maker-checker transactions", () => {
  it("rejects self-approval including an administrator", async () => {
    const snapshot = structuredClone(state);
    await expect(approveExpense(10, 7, 2)).rejects.toMatchObject({ status: 403 }); unchanged(snapshot);
  });
  it("rejects self-rejection", async () => {
    await expect(rejectExpense(10, 7, "No", 2)).rejects.toMatchObject({ status: 403 });
  });
  it("rejects an expense belonging to another society", async () => {
    await expect(approveExpense(10, 9, 3)).rejects.toMatchObject({ status: 404 });
    expect(state.ledger).toHaveLength(0);
  });
  it("requires explicit tenant context", async () => {
    await expect(approveExpense(10, 9)).rejects.toMatchObject({ status: 400 });
    expect(pool.getConnection).not.toHaveBeenCalled();
  });
  it("commits approval and debit on the same connection", async () => {
    await approveExpense(10, 9, 2);
    expect(state.expenses[0].status).toBe("APPROVED"); expect(state.ledger).toHaveLength(1);
    expect(connections).toHaveLength(1); expect(connections[0].commit).toHaveBeenCalledTimes(1);
  });
  it.each(["INSERT INTO ledger_transactions", "UPDATE vendor_expenses"])("rolls back on %s failure", async failure => {
    failOn = failure; const snapshot = structuredClone(state);
    await expect(approveExpense(10, 9, 2)).rejects.toThrow("simulated persistence failure"); unchanged(snapshot);
    expect(connections[0].rollback).toHaveBeenCalledTimes(1);
  });
  it("allows only one of two concurrent approvals", async () => {
    const results = await Promise.allSettled([approveExpense(10, 9, 2), approveExpense(10, 11, 2)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(state.ledger).toHaveLength(1);
  });
  it("prevents approval racing with rejection from writing inconsistent status", async () => {
    const results = await Promise.allSettled([rejectExpense(10, 9, "Rejected", 2), approveExpense(10, 11, 2)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(state.expenses[0].status).toBe("REJECTED"); expect(state.ledger).toHaveLength(0);
  });
  it("rolls back an auto-approved expense if its debit fails", async () => {
    failOn = "INSERT INTO ledger_transactions"; const snapshot = structuredClone(state);
    await expect(logExpense({ societyId: 2, vendorName: "Vendor", expenseCategory: "AMC", amount: 1000, incurredAt: "2026-12-01", createdBy: 7 })).rejects.toThrow();
    unchanged(snapshot); expect(notifyExpenseRequiresApproval).not.toHaveBeenCalled();
  });
});

describe("Payment reconciliation transactions", () => {
  it("commits reconciliation, paid bill and credit together", async () => {
    await verifyAndReconcile(30, 9, 2);
    expect(state.bills[0].status).toBe("PAID"); expect(state.recs[0].status).toBe("VERIFIED"); expect(state.ledger).toHaveLength(1);
    expect(connections).toHaveLength(1); expect(notifyPaymentVerified).toHaveBeenCalledTimes(1);
  });
  it("rejects a reconciliation from another society", async () => {
    await expect(verifyAndReconcile(30, 9, 3)).rejects.toMatchObject({ status: 404 });
    expect(state.ledger).toHaveLength(0);
  });
  it("rejects a bill from another society even if the reconciliation is inconsistent", async () => {
    state.bills[0].society_id = 3;
    await expect(verifyAndReconcile(30, 9, 2)).rejects.toMatchObject({ status: 404 });
  });
  it("does not mark a partial payment as full settlement", async () => {
    state.recs[0].amount = 1;
    await expect(verifyAndReconcile(30, 9, 2)).rejects.toMatchObject({ status: 409 });
    expect(state.bills[0].status).toBe("PENDING");
  });
  it.each(["INSERT INTO ledger_transactions", "UPDATE upi_reconciliations", "UPDATE maintenance_bills", "UPDATE upi_payment_sessions"])("rolls back on %s failure", async failure => {
    failOn = failure; const snapshot = structuredClone(state);
    await expect(verifyAndReconcile(30, 9, 2)).rejects.toThrow(); unchanged(snapshot);
    expect(notifyPaymentVerified).not.toHaveBeenCalled();
  });
  it("allows only one concurrent reconciliation for the same bill", async () => {
    const results = await Promise.allSettled([verifyAndReconcile(30, 9, 2), verifyAndReconcile(30, 11, 2)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(state.ledger).toHaveLength(1);
  });
  it("rejects a different reconciliation for an already paid bill", async () => {
    state.bills[0].status = "PAID";
    await expect(verifyAndReconcile(30, 9, 2)).rejects.toMatchObject({ status: 409 });
    expect(state.ledger).toHaveLength(0);
  });
  it("rolls back the whole batch when a later item fails", async () => {
    const snapshot = structuredClone(state);
    await expect(batchReconcileBankStatement({ societyId: 2, verifiedBy: 9,
      items: [{ reconciliationId: 30, amount: 7500 }, { billId: 999, amount: 100, extractedUtr: "987654321012" }] })).rejects.toMatchObject({ status: 404 });
    unchanged(snapshot); expect(notifyPaymentVerified).not.toHaveBeenCalled();
  });
  it("requires a real reference for a bank statement match", async () => {
    await expect(batchReconcileBankStatement({ societyId: 2, verifiedBy: 9, items: [{ billId: 20, amount: 7500 }] })).rejects.toMatchObject({ status: 400 });
    expect(state.ledger).toHaveLength(0);
  });
  it("settles a valid bank statement match atomically", async () => {
    const result = await batchReconcileBankStatement({ societyId: 2, verifiedBy: 9, items: [{ billId: 20, amount: 7500, extractedUtr: "987654321012" }] });
    expect(result.reconciledCount).toBe(1); expect(state.bills[0].status).toBe("PAID"); expect(state.ledger).toHaveLength(1);
  });
});
