import crypto from "node:crypto";
import pool from "../config/db.js";
import * as upiSessionModel from "../models/upiPaymentSessionModel.js";
import * as billingModel from "../models/billingModel.js";
import * as configModel from "../models/configModel.js";
import * as societyModel from "../models/societyModel.js";
import * as ledgerModel from "../models/ledgerModel.js";
import { notifyUpiSubmitted } from "./notificationService.js";

/**
 * Generates an NPCI-compliant UPI Intent URI.
 */
export function generateUpiIntentUri({ vpa, payeeName, amount, referenceId, description }) {
  // In NPCI UPI spec, 'pa' MUST NOT encode '@' to '%40' — mobile apps like Google Pay & PhonePe treat '%40' literally as an invalid handle
  const cleanVpa = vpa.trim();
  const cleanName = encodeURIComponent(payeeName.trim());
  const cleanAmt = Number(amount).toFixed(2);
  const cleanRef = referenceId ? encodeURIComponent(referenceId.trim()) : "";
  const cleanNote = description ? encodeURIComponent(description.replace(/#/g, "").trim()) : "";

  // Standard NPCI spec: pa=VPA, pn=Name, am=Amount, cu=INR, tr=RefId, tn=Note
  let uri = `upi://pay?pa=${cleanVpa}&pn=${cleanName}&am=${cleanAmt}&cu=INR`;
  if (cleanRef) uri += `&tr=${cleanRef}`;
  if (cleanNote) uri += `&tn=${cleanNote}`;
  return uri;
}

/**
 * Verifies webhook HMAC-SHA256 signature against society/platform secret.
 */
export function verifyWebhookSignature({ rawBody, signature, secret }) {
  if (!Buffer.isBuffer(rawBody) || typeof signature !== "string" ||
      typeof secret !== "string" || !secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
  return crypto.timingSafeEqual(Buffer.from(signature, "hex"), expected);
}

/**
 * Initiates a dynamic zero-fee sovereign UPI checkout session for a bill.
 */
export async function createPaymentSession({ billId, societyId = 1, user = null }) {
  const bill = await billingModel.findBillById(billId, societyId);
  if (!bill) {
    throw Object.assign(new Error("Maintenance bill not found"), { status: 404 });
  }

  assertBillAccess(bill, user);

  if (bill.status === "PAID") {
    throw Object.assign(new Error("This bill has already been paid and reconciled"), { status: 409 });
  }

  // Check if an active unexpired session already exists
  const existing = await upiSessionModel.findLatestActiveSession(billId, societyId);
  const vpaVal =
    (await configModel.get("SOCIETY_UPI_VPA", societyId)) ||
    (await configModel.get("UPI_VPA", societyId)) ||
    "9525621552@upi";
  const society = (await societyModel.findById(societyId)) || { name: "Vastu Heights CHS" };

  if (existing && existing.vpa === vpaVal) {
    const intentUri = generateUpiIntentUri({
      vpa: existing.vpa,
      payeeName: society.name,
      amount: existing.amount,
      referenceId: existing.reference_id,
      description: `Maint Flat ${bill.wing || ""}-${bill.flat_number || bill.flat_id} Bill ${bill.id}`,
    });

    return {
      referenceId: existing.reference_id,
      amount: Number(existing.amount),
      vpa: existing.vpa,
      payeeName: society.name,
      upiIntentUri: intentUri,
      expiresAt: existing.expires_at,
      bill: {
        id: bill.id,
        flatNumber: `${bill.wing || ""}-${bill.flat_number || bill.flat_id}`,
        billingCycle: bill.billing_cycle,
        totalAmount: Number(bill.total_amount),
      },
    };
  }

  // Generate deterministic reference: VL-S<socId>-B<billId>-<timestampHex><randomHex>
  const tsHex = Date.now().toString(36).toUpperCase();
  const randHex = Math.random().toString(36).substring(2, 6).toUpperCase();
  const referenceId = `VL-S${societyId}-B${billId}-${tsHex}${randHex}`;

  const amount = Number(bill.total_amount);

  await upiSessionModel.createSession({
    societyId,
    billId,
    referenceId,
    amount,
    vpa: vpaVal,
    gatewayProvider: "SOVEREIGN_UPI",
    expiresInMinutes: 30,
  });

  const intentUri = generateUpiIntentUri({
    vpa: vpaVal,
    payeeName: society.name,
    amount,
    referenceId,
    description: `Maint Flat ${bill.wing || ""}-${bill.flat_number || bill.flat_id} Bill ${bill.id}`,
  });

  const session = await upiSessionModel.findSessionByRef(referenceId, societyId);

  return {
    referenceId,
    amount,
    vpa: vpaVal,
    payeeName: society.name,
    upiIntentUri: intentUri,
    expiresAt: session?.expires_at,
    bill: {
      id: bill.id,
      flatNumber: `${bill.wing || ""}-${bill.flat_number || bill.flat_id}`,
      billingCycle: bill.billing_cycle,
      totalAmount: amount,
    },
  };
}

/**
 * Checks session payment status (polled by frontend while QR is open).
 */
export async function getSessionStatus(referenceId, societyId = null) {
  const session = await upiSessionModel.findSessionByRef(referenceId, societyId);
  if (!session) {
    throw Object.assign(new Error("Payment session not found"), { status: 404 });
  }

  // Auto-expire if time has passed
  if (session.status === "PENDING" && new Date(session.expires_at) < new Date()) {
    await upiSessionModel.updateSessionStatus(referenceId, "EXPIRED");
    session.status = "EXPIRED";
  }

  return {
    referenceId: session.reference_id,
    billId: session.bill_id,
    amount: Number(session.amount),
    status: session.status,
    utr: session.utr,
    paidAt: session.paid_at,
  };
}

// A user-entered UTR is a claim, never evidence that funds reached the bank.
function assertBillAccess(bill, user) {
  if (!user?.id || (!user.isSuperadmin && user.role === "RESIDENT" &&
      Number(user.flatId) !== Number(bill.flat_id))) {
    throw Object.assign(new Error("You cannot access this bill"), { status: 403 });
  }
}

function amountInPaise(value) {
  const text = String(value ?? "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const paise = Math.round(Number(text) * 100);
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}

export async function confirmPaymentSession({ referenceId, utr, societyId, user }) {
  const session = await upiSessionModel.findSessionByRef(referenceId, societyId);
  if (!session) throw Object.assign(new Error("Payment session not found"), { status: 404 });
  const bill = await billingModel.findBillById(session.bill_id, societyId);
  if (!bill) throw Object.assign(new Error("Bill not found"), { status: 404 });
  assertBillAccess(bill, user);
  if (session.status !== "PENDING" || new Date(session.expires_at) <= new Date() || bill.status === "PAID") {
    throw Object.assign(new Error("Payment session is no longer pending; refresh the bill"), { status: 409 });
  }
  const cleanUtr = String(utr || "").trim();
  if (!/^\d{10,22}$/.test(cleanUtr)) {
    throw Object.assign(new Error("Enter a 10 to 22-digit bank reference"), { status: 400 });
  }
  const reconciliationId = await billingModel.insertUpiReconciliation({
    societyId, billId: bill.id, utr: cleanUtr, amount: Number(bill.total_amount), submittedBy: user.id,
  });
  try {
    await notifyUpiSubmitted({ societyId, flatNumber: bill.flat_number || String(bill.flat_id),
      amount: Number(bill.total_amount), utr: cleanUtr, billId: bill.id });
  } catch { /* Submission is saved even if notification delivery fails. */ }
  return { status: "SUBMITTED", billId: bill.id, reconciliationId, utr: cleanUtr };
}

/** Only a bank/provider callback authenticated over its original bytes may settle a bill. */
export async function processGatewayWebhook({ signature = null, rawBody = null }) {
  const secret = process.env.GATEWAY_WEBHOOK_SECRET;
  if (!secret) throw Object.assign(new Error("Payment webhook is not configured"), { status: 503 });
  if (!verifyWebhookSignature({ rawBody, signature, secret })) {
    throw Object.assign(new Error("Invalid payment webhook signature"), { status: 401 });
  }
  let payload;
  try { payload = JSON.parse(rawBody.toString("utf8")); } catch {
    throw Object.assign(new Error("Invalid webhook JSON"), { status: 400 });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw Object.assign(new Error("Invalid payment callback"), { status: 400 });
  }
  const referenceId = payload.referenceId || payload.tr || payload.transactionRef || payload.orderId;
  const utr = payload.utr || payload.rrn || payload.bankRefNo;
  const status = String(payload.status || "").toUpperCase();
  const paise = amountInPaise(payload.amount);
  if (typeof referenceId !== "string" || !referenceId || typeof utr !== "string" ||
      !/^\d{10,22}$/.test(utr) || !paise || (payload.currency && payload.currency !== "INR")) {
    throw Object.assign(new Error("Invalid payment reference, amount, UTR or currency"), { status: 400 });
  }
  if (!["SUCCESS", "COMPLETED", "TXN_SUCCESS", "PAID"].includes(status)) {
    // Do not allow late failure callbacks to overwrite a successful settlement.
    return { processed: false, reason: "Payment is not confirmed successful" };
  }

  const conn = await pool.getConnection();
  let result;
  let settlementSocietyId;
  try {
    await conn.beginTransaction();
    const [candidates] = await conn.execute("SELECT * FROM upi_payment_sessions WHERE reference_id = ?", [referenceId]);
    if (!candidates[0]) throw Object.assign(new Error("Payment session not found"), { status: 404 });
    await conn.execute("SELECT id FROM societies WHERE id = ? FOR UPDATE", [candidates[0].society_id]);
    const [sessions] = await conn.execute(
      "SELECT * FROM upi_payment_sessions WHERE reference_id = ? FOR UPDATE", [referenceId]);
    const session = sessions[0];
    if (!session) throw Object.assign(new Error("Payment session not found"), { status: 404 });
    const [bills] = await conn.execute(
      "SELECT * FROM maintenance_bills WHERE id = ? AND society_id = ? FOR UPDATE",
      [session.bill_id, session.society_id]);
    const bill = bills[0];
    if (!bill) throw Object.assign(new Error("Bill not found"), { status: 404 });
    if (paise !== amountInPaise(session.amount) || paise !== amountInPaise(bill.total_amount)) {
      throw Object.assign(new Error("Payment amount does not match the bill and session"), { status: 409 });
    }
    if (session.status === "SUCCESS" && session.utr === utr && bill.status === "PAID") {
      await conn.commit();
      return { alreadyProcessed: true, billId: bill.id, utr };
    }
    if (session.status === "SUCCESS" || bill.status === "PAID") {
      throw Object.assign(new Error("Bill or session already settled with another payment"), { status: 409 });
    }
    const [recs] = await conn.execute("SELECT * FROM upi_reconciliations WHERE utr = ? FOR UPDATE", [utr]);
    let recId = recs[0]?.id;
    if (recs[0]) {
      if (Number(recs[0].society_id) !== Number(session.society_id) ||
          Number(recs[0].bill_id) !== Number(bill.id) || recs[0].status !== "SUBMITTED" ||
          amountInPaise(recs[0].amount) !== paise) {
        throw Object.assign(new Error("Bank reference already used or mismatched"), { status: 409 });
      }
      await conn.execute("UPDATE upi_reconciliations SET status = 'VERIFIED', verified_by = NULL, reconciled_at = NOW() WHERE id = ?", [recId]);
    } else {
      const [inserted] = await conn.execute(
        "INSERT INTO upi_reconciliations (society_id, bill_id, utr, amount, status, reconciled_at) VALUES (?, ?, ?, ?, 'VERIFIED', NOW())",
        [session.society_id, bill.id, utr, paise / 100]);
      recId = inserted.insertId;
    }
    const tx = await ledgerModel.appendTransaction({
      societyId: session.society_id, transactionType: "CREDIT", category: "MAINTENANCE",
      referenceType: "upi_reconciliation", referenceId: recId,
      description: `Verified UPI payment — Bill #${bill.id} (UTR: ${utr})`, amount: paise / 100,
    }, conn);
    await conn.execute("UPDATE maintenance_bills SET status = 'PAID' WHERE id = ? AND society_id = ?", [bill.id, session.society_id]);
    await conn.execute("UPDATE upi_payment_sessions SET status = 'SUCCESS', utr = ?, payer_vpa = ?, paid_at = NOW() WHERE reference_id = ?",
      [utr, payload.payerVpa || payload.senderVpa || null, referenceId]);
    await conn.commit();
    settlementSocietyId = session.society_id;
    result = { processed: true, billId: bill.id, referenceId, utr, amount: paise / 100, ledgerId: tx.insertId };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  try {
    const { sendReceiptNotification } = await import("./whatsappService.js");
    await sendReceiptNotification({ billId: result.billId, societyId: settlementSocietyId,
      utr: result.utr, amount: result.amount, ledgerRef: String(result.ledgerId) });
  } catch { /* Settlement is committed even if receipt delivery fails. */ }
  return result;
}
