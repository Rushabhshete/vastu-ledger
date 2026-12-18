import { z } from "zod";
import * as billingService from "../services/billingService.js";
import * as billingModel from "../models/billingModel.js";
import * as reconciliationService from "../services/reconciliationService.js";
import * as upiGatewayService from "../services/upiGatewayService.js";
import { success, created, fail } from "../utils/apiResponse.js";

export const generateBillsSchema = z.object({
  billingCycle: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const submitUtrSchema = z.object({
  billId: z.number().int().positive(),
  utr:    z.string().min(10).max(22),
  amount: z.number().positive(),
});

export const batchReconcileSchema = z.object({
  items: z
    .array(
      z.object({
        billId: z.number().int().positive().nullable().optional(),
        reconciliationId: z.number().int().positive().nullable().optional(),
        amount: z.number().positive(),
        extractedUtr: z.string().nullable().optional(),
      })
    )
    .min(1, "At least one item must be selected for reconciliation"),
});

export const createPaymentSessionSchema = z.object({
  billId: z.number().int().positive(),
});

export const confirmPaymentSessionSchema = z.object({
  referenceId: z.string().min(5),
  utr: z.string().min(10).max(22),
});

export async function generateBills(req, res) {
  const societyId = req.societyId || 1;
  const bills = await billingService.generateMonthlyBills(societyId, req.body.billingCycle);
  return created(res, bills, `Generated ${bills.length} bills`);
}

export async function listBills(req, res) {
  const { status, cycle } = req.query;
  const societyId = req.societyId || 1;
  const bills = await billingModel.listBills({ status, cycle, societyId });
  return success(res, bills);
}

export async function myBills(req, res) {
  if (!req.user.flatId) return fail(res, "No flat assigned", 400);
  const societyId = req.societyId || 1;
  const bills = await billingModel.findBillsByFlat(req.user.flatId, societyId);
  return success(res, bills);
}

export async function calculateLateFee(req, res) {
  const billId = Number(req.params.id);
  const fee = await billingService.calculateLateFee(billId);
  return success(res, { billId, lateFee: fee });
}

export async function submitUtr(req, res) {
  const societyId = req.societyId || 1;
  const bill = await billingModel.findBillById(req.body.billId, societyId);
  if (!bill) return fail(res, "Bill not found", 404);
  const role = req.societyRole || req.user.role;
  if (!req.user.isSuperadmin && role === "RESIDENT" &&
      Number(req.flatId ?? req.user.flatId) !== Number(bill.flat_id)) return fail(res, "Forbidden", 403);
  if (bill.status === "PAID") return fail(res, "Bill already paid", 409);
  if (!/^\d{10,22}$/.test(req.body.utr) || Number(req.body.amount) !== Number(bill.total_amount)) {
    return fail(res, "Bank reference or bill amount does not match", 400);
  }
  const id = await reconciliationService.submitUtr({
    societyId,
    billId:      req.body.billId,
    utr:         req.body.utr,
    amount:      req.body.amount,
    submittedBy: req.user.id,
  });
  return created(res, { reconciliationId: id });
}

export async function listPendingReconciliations(req, res) {
  const societyId = req.societyId || 1;
  const recs = await billingModel.listPendingReconciliations(societyId);
  return success(res, recs);
}

export async function verifyUtr(req, res) {
  const result = await reconciliationService.verifyAndReconcile(
    Number(req.params.id),
    req.user.id,
    req.societyId
  );
  return success(res, result, "Payment verified and ledger updated");
}

export async function previewBankStatement(req, res) {
  if (!req.file || !req.file.buffer) {
    return fail(res, "Bank statement file (.csv, .xlsx, .xls) is required", 400);
  }
  const societyId = req.societyId || 1;
  const preview = await reconciliationService.previewBankStatement({
    fileBuffer: req.file.buffer,
    originalFilename: req.file.originalname,
    societyId,
  });
  return success(res, preview, "Bank statement parsed and matched successfully");
}

export async function batchReconcileBankStatement(req, res) {
  const societyId = req.societyId || 1;
  const result = await reconciliationService.batchReconcileBankStatement({
    items: req.body.items,
    societyId,
    verifiedBy: req.user.id,
  });
  return success(res, result, `Successfully auto-reconciled ${result.reconciledCount} payments`);
}

export async function createPaymentSession(req, res) {
  const societyId = req.societyId || 1;
  const session = await upiGatewayService.createPaymentSession({
    billId: req.body.billId,
    societyId,
    user: { ...req.user, role: req.societyRole || req.user.role, flatId: req.flatId ?? req.user.flatId },
  });
  return created(res, session, "UPI dynamic payment session created");
}

export async function confirmPaymentSession(req, res) {
  const societyId = req.societyId || 1;
  const result = await upiGatewayService.confirmPaymentSession({
    referenceId: req.body.referenceId,
    utr: req.body.utr,
    societyId,
    user: { ...req.user, role: req.societyRole || req.user.role, flatId: req.flatId ?? req.user.flatId },
  });
  return success(res, result, "Payment reference submitted; awaiting verification");
}

export async function getSessionStatus(req, res) {
  const societyId = req.societyId || null;
  const status = await upiGatewayService.getSessionStatus(req.params.referenceId, societyId);
  return success(res, status);
}

export async function processGatewayWebhook(req, res) {
  const signature = req.headers["x-webhook-signature"] || req.headers["x-verify"] || null;
  const result = await upiGatewayService.processGatewayWebhook({
    payload: req.body,
    signature,
    rawBody: req.rawBody,
  });
  return success(res, result, "Gateway payment processed and reconciled");
}
