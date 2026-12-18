import * as billingModel from "../models/billingModel.js";
import * as ledgerModel from "../models/ledgerModel.js";
import * as flatModel from "../models/flatModel.js";
import { notifyUpiSubmitted, notifyPaymentVerified } from "./notificationService.js";
import { financialTransaction } from "../utils/financialTransaction.js";
import { parseRawBankStatement } from "../utils/bankStatementParser.js";

/**
 * Submit a UPI UTR for a bill (resident self-report).
 */
export async function submitUtr({ billId, utr, amount, submittedBy, societyId = null }) {
  let targetSocId = societyId;
  const bill = await billingModel.findBillById(billId);
  if (bill && !targetSocId) {
    targetSocId = bill.society_id;
  }

  const recId = await billingModel.insertUpiReconciliation({
    societyId: targetSocId || 1,
    billId,
    utr,
    amount,
    submittedBy,
  });

  // Asynchronously notify treasurer & admins
  (async () => {
    try {
      const flat = bill?.flat_id ? await flatModel.findById(bill.flat_id) : null;
      const flatNumber = flat ? `Flat ${flat.wing}-${flat.number}` : `Bill #${billId}`;
      await notifyUpiSubmitted({
        societyId: targetSocId || 1,
        flatNumber,
        amount,
        utr,
        billId,
      });
    } catch {
      // Non-blocking notification
    }
  })();

  return recId;
}

/**
 * Treasurer verifies a UTR — marks bill PAID and creates a hash-chained CREDIT ledger entry scoped to the society.
 */
function money(value) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(String(value ?? ""))) return null;
  const paise = Math.round(Number(value) * 100);
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}

async function reconcileItem(conn, { reconciliationId, billId, amount, extractedUtr }, verifiedBy, societyId) {
  let rec;
  if (reconciliationId) {
    const [rows] = await conn.execute(
      "SELECT * FROM upi_reconciliations WHERE id = ? AND society_id = ? FOR UPDATE", [reconciliationId, societyId]);
    rec = rows[0];
    if (!rec) throw Object.assign(new Error("Reconciliation not found in this society"), { status: 404 });
    if (rec.status !== "SUBMITTED") throw Object.assign(new Error("Payment already processed"), { status: 409 });
    if (billId && Number(billId) !== Number(rec.bill_id)) throw Object.assign(new Error("Reconciliation bill mismatch"), { status: 409 });
    billId = rec.bill_id;
  }
  const [bills] = await conn.execute(
    "SELECT * FROM maintenance_bills WHERE id = ? AND society_id = ? FOR UPDATE", [billId, societyId]);
  const bill = bills[0];
  if (!bill) throw Object.assign(new Error("Bill not found in this society"), { status: 404 });
  if (!["PENDING", "OVERDUE"].includes(bill.status)) throw Object.assign(new Error("Bill already paid or unavailable"), { status: 409 });
  const paise = money(rec ? rec.amount : amount);
  if (!paise || paise !== money(bill.total_amount) || (amount !== undefined && money(amount) !== paise)) {
    throw Object.assign(new Error("Payment amount must match the full outstanding bill"), { status: 409 });
  }
  if (rec && !/^\d{10,22}$/.test(rec.utr)) throw Object.assign(new Error("A valid bank UTR is required"), { status: 400 });
  if (rec && extractedUtr && rec.utr !== extractedUtr) throw Object.assign(new Error("Bank reference mismatch"), { status: 409 });
  if (!rec) {
    if (typeof extractedUtr !== "string" || !/^\d{10,22}$/.test(extractedUtr)) {
      throw Object.assign(new Error("A real bank UTR is required"), { status: 400 });
    }
    const [inserted] = await conn.execute(
      "INSERT INTO upi_reconciliations (society_id, bill_id, utr, amount, submitted_by, status) VALUES (?, ?, ?, ?, NULL, 'SUBMITTED')",
      [societyId, bill.id, extractedUtr, paise / 100]);
    rec = { id: inserted.insertId, utr: extractedUtr, amount: paise / 100 };
  }
  const tx = await ledgerModel.appendTransaction({ societyId, transactionType: "CREDIT", category: "MAINTENANCE",
    referenceType: "upi_reconciliation", referenceId: rec.id,
    description: `Maintenance payment verified - Bill #${bill.id} (UTR: ${rec.utr})`,
    amount: paise / 100, createdBy: verifiedBy }, conn);
  await conn.execute(
    "UPDATE upi_reconciliations SET status = 'VERIFIED', verified_by = ?, reconciled_at = NOW() WHERE id = ? AND society_id = ? AND status = 'SUBMITTED'",
    [verifiedBy, rec.id, societyId]);
  await conn.execute("UPDATE maintenance_bills SET status = 'PAID' WHERE id = ? AND society_id = ?", [bill.id, societyId]);
  // Keep an open checkout in sync with manual/bank-statement verification.
  await conn.execute("UPDATE upi_payment_sessions SET status = 'SUCCESS', utr = ?, paid_at = NOW() WHERE bill_id = ? AND society_id = ? AND status = 'PENDING'",
    [rec.utr, bill.id, societyId]);
  return { ledgerId: tx.insertId, billId: bill.id, reconciliationId: rec.id, amount: paise / 100,
    balance: tx.balanceAfter, societyId, submittedBy: rec.submitted_by };
}

async function notifyReconciled(result) {
  if (!result.submittedBy) return;
  try { await notifyPaymentVerified({ societyId: result.societyId, userId: result.submittedBy,
    amount: result.amount, billId: result.billId, flatNumber: `Bill #${result.billId}` }); }
  catch { /* Financial commit is independent of notification delivery. */ }
}

export async function verifyAndReconcile(reconciliationId, verifiedBy, societyId) {
  const result = await financialTransaction(societyId, conn => reconcileItem(conn, { reconciliationId }, verifiedBy, societyId));
  await notifyReconciled(result);
  return result;
}

/**
 * Parses and cross-references a bank statement (.csv, .xlsx, .xls) against society bills and UTRs.
 */
export async function previewBankStatement({ fileBuffer, originalFilename, societyId = 1 }) {
  const transactions = parseRawBankStatement(fileBuffer);

  const [pendingBills, existingRecs] = await Promise.all([
    billingModel.findPendingBillsWithDetails(societyId),
    billingModel.findReconciliationsBySociety(societyId),
  ]);

  // Index existing reconciliations by UTR
  const utrToRec = new Map();
  for (const r of existingRecs) {
    if (r.utr) {
      utrToRec.set(String(r.utr).trim(), r);
    }
  }

  const pendingByBillId = new Map();
  for (const b of pendingBills) {
    pendingByBillId.set(b.id, b);
  }

  const items = [];
  let matchedCount = 0;
  let matchedAmount = 0;
  let mismatchCount = 0;
  let unmatchedCount = 0;
  let alreadyVerifiedCount = 0;

  for (let idx = 0; idx < transactions.length; idx++) {
    const tx = transactions[idx];
    const utr = tx.extractedUtr ? String(tx.extractedUtr).trim() : null;
    const narrationUpper = (tx.narration || "").toUpperCase();

    let matchedItem = {
      id: idx + 1,
      rowNumber: tx.rowNumber,
      date: tx.date,
      narration: tx.narration,
      reference: tx.reference,
      extractedUtr: utr,
      amount: tx.amount,
      status: "UNMATCHED",
      matchType: "NONE",
      confidence: 0,
      billId: null,
      billTotal: null,
      flatNumber: null,
      residentName: null,
      reconciliationId: null,
      expectedAmount: null,
      selected: false,
    };

    // Strategy 1: Direct UTR lookup in upi_reconciliations
    if (utr && utrToRec.has(utr)) {
      const rec = utrToRec.get(utr);
      const bill = pendingByBillId.get(rec.bill_id) || (await billingModel.findBillById(rec.bill_id, societyId));
      const flatLabel =
        bill?.wing && bill?.flat_number
          ? `Flat ${bill.wing}-${bill.flat_number}`
          : rec.flat_number
          ? `Flat ${rec.wing}-${rec.flat_number}`
          : "Assigned Flat";

      if (rec.status === "VERIFIED") {
        matchedItem.status = "ALREADY_VERIFIED";
        matchedItem.matchType = "DIRECT_UTR";
        matchedItem.confidence = 100;
        matchedItem.billId = rec.bill_id;
        matchedItem.billTotal = Number(rec.bill_total || bill?.total_amount || rec.amount);
        matchedItem.flatNumber = flatLabel;
        matchedItem.residentName = rec.full_name || bill?.full_name || "Resident";
        matchedItem.reconciliationId = rec.id;
        matchedItem.selected = false;
        alreadyVerifiedCount++;
      } else if (rec.status === "SUBMITTED") {
        const diff = Math.abs(Number(tx.amount) - Number(rec.amount));
        if (diff <= 1) {
          matchedItem.status = "MATCHED_UTR";
          matchedItem.matchType = "DIRECT_UTR";
          matchedItem.confidence = 100;
          matchedItem.billId = rec.bill_id;
          matchedItem.billTotal = Number(rec.bill_total || bill?.total_amount || rec.amount);
          matchedItem.flatNumber = flatLabel;
          matchedItem.residentName = rec.full_name || bill?.full_name || "Resident";
          matchedItem.reconciliationId = rec.id;
          matchedItem.selected = true; // Pre-checked for 1-click batch reconcile
          matchedCount++;
          matchedAmount += Number(tx.amount);
        } else {
          matchedItem.status = "AMOUNT_MISMATCH";
          matchedItem.matchType = "DIRECT_UTR";
          matchedItem.confidence = 70;
          matchedItem.billId = rec.bill_id;
          matchedItem.billTotal = Number(rec.bill_total || bill?.total_amount || rec.amount);
          matchedItem.flatNumber = flatLabel;
          matchedItem.residentName = rec.full_name || bill?.full_name || "Resident";
          matchedItem.reconciliationId = rec.id;
          matchedItem.expectedAmount = Number(rec.amount);
          matchedItem.selected = false;
          mismatchCount++;
        }
      }
    } else {
      // Strategy 2: Smart Flat / Resident Name Matching on pending bills
      let smartFoundBill = null;

      for (const b of pendingBills) {
        const wing = (b.wing || "").toUpperCase();
        const num = (b.flat_number || "").toUpperCase();
        const fullName = (b.full_name || "").toUpperCase();

        const flatPatterns = [
          `${wing}-${num}`,
          `${wing}${num}`,
          `FLAT ${num}`,
          `FLAT-${num}`,
          `FLAT ${wing}-${num}`,
          `FLAT ${wing}${num}`,
        ];

        const hasFlat = flatPatterns.some((pat) => pat.length > 1 && narrationUpper.includes(pat));
        const hasName =
          fullName.length > 3 &&
          (narrationUpper.includes(fullName) ||
            fullName.split(" ").some((part) => part.length >= 4 && narrationUpper.includes(part)));

        if (hasFlat || hasName) {
          smartFoundBill = b;
          break;
        }
      }

      if (smartFoundBill) {
        const diff = Math.abs(Number(tx.amount) - Number(smartFoundBill.total_amount));
        const flatLabel = `Flat ${smartFoundBill.wing}-${smartFoundBill.flat_number}`;
        if (diff <= 1) {
          matchedItem.status = "SMART_MATCH";
          matchedItem.matchType = "SMART_FLAT_AMOUNT";
          matchedItem.confidence = 90;
          matchedItem.billId = smartFoundBill.id;
          matchedItem.billTotal = Number(smartFoundBill.total_amount);
          matchedItem.flatNumber = flatLabel;
          matchedItem.residentName = smartFoundBill.full_name || "Resident";
          matchedItem.selected = true; // Pre-checked for 1-click batch reconcile
          matchedCount++;
          matchedAmount += Number(tx.amount);
        } else {
          matchedItem.status = "POTENTIAL_MATCH_MISMATCH";
          matchedItem.matchType = "SMART_FLAT_AMOUNT";
          matchedItem.confidence = 60;
          matchedItem.billId = smartFoundBill.id;
          matchedItem.billTotal = Number(smartFoundBill.total_amount);
          matchedItem.flatNumber = flatLabel;
          matchedItem.residentName = smartFoundBill.full_name || "Resident";
          matchedItem.expectedAmount = Number(smartFoundBill.total_amount);
          matchedItem.selected = false;
          mismatchCount++;
        }
      } else {
        unmatchedCount++;
      }
    }

    items.push(matchedItem);
  }

  const totalCredits = items.length;
  const totalCreditAmount = items.reduce((sum, it) => sum + Number(it.amount), 0);

  return {
    filename: originalFilename,
    totalCredits,
    totalCreditAmount,
    matchedCount,
    matchedAmount,
    mismatchCount,
    unmatchedCount,
    alreadyVerifiedCount,
    items,
  };
}

/**
 * Commits a batch of bank statement matches to the ledger atomically.
 */
export async function batchReconcileBankStatement({ items, societyId, verifiedBy }) {
  if (!Array.isArray(items) || !items.length) throw Object.assign(new Error("No items selected for reconciliation"), { status: 400 });
  const results = await financialTransaction(societyId, async conn => {
    const settled = [];
    for (const item of items) {
      if (!item.reconciliationId && !item.billId) throw Object.assign(new Error("A bill or reconciliation is required"), { status: 400 });
      settled.push(await reconcileItem(conn, item, verifiedBy, societyId));
    }
    return settled;
  });
  for (const result of results) await notifyReconciled(result);
  return { reconciledCount: results.length, totalAmount: results.reduce((sum, result) => sum + Math.round(result.amount * 100), 0) / 100,
    reconciledResults: results };
}
