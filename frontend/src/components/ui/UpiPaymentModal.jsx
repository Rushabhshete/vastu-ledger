import React, { useState, useEffect, useRef } from "react";
import { QRCodeSVG } from "qrcode.react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  Copy,
  Check,
  QrCode,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Clock,
  Sparkles,
  Smartphone,
  CheckCircle2,
  Zap,
  Info,
  Edit3,
  Download,
} from "lucide-react";
import { buildUpiUri, buildAppUpiLinks } from "../../utils/upiQrGenerator.js";
import { formatINR } from "../../utils/formatCurrency.js";
import { useSocietyConfig } from "../../context/SocietyConfigContext.jsx";
import * as billingService from "../../services/billingService.js";

export function UpiPaymentModal({ isOpen, onClose, bill, onSuccess }) {
  const { upiVpa: contextVpa, societyName: contextSocietyName } = useSocietyConfig();
  const [activeTab, setActiveTab] = useState("instant"); // 'instant' | 'manual'
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [showQrOnMobile, setShowQrOnMobile] = useState(false);
  const [showBhimHelp, setShowBhimHelp] = useState(false);

  // Custom VPA toggle for testing real personal / merchant handles
  const [customVpa, setCustomVpa] = useState("");
  const [isEditingVpa, setIsEditingVpa] = useState(false);

  // Dynamic Session State
  const [session, setSession] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const [isSuccess, setIsSuccess] = useState(false);
  const [confirmedUtr, setConfirmedUtr] = useState("");

  // Post-Launch & App Return State
  const [appLaunched, setAppLaunched] = useState(false);
  const [launchedAppName, setLaunchedAppName] = useState("UPI App");
  const [returnedFromApp, setReturnedFromApp] = useState(false);
  const [confirmUtrInput, setConfirmUtrInput] = useState("");
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [qrSavedSuccess, setQrSavedSuccess] = useState(false);

  // Manual UTR Fallback State
  const [manualUtr, setManualUtr] = useState("");
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualError, setManualError] = useState("");
  const [manualSubmittedSuccess, setManualSubmittedSuccess] = useState(false);

  const pollTimerRef = useRef(null);

  // Initialize or reset session when modal opens
  useEffect(() => {
    if (!isOpen || !bill) {
      setSession(null);
      setIsSuccess(false);
      setConfirmedUtr("");
      setAppLaunched(false);
      setReturnedFromApp(false);
      setConfirmUtrInput("");
      setConfirmError("");
      setManualUtr("");
      setManualError("");
      setManualSubmittedSuccess(false);
      setShowBhimHelp(false);
      setIsEditingVpa(false);
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      return;
    }

    let isMounted = true;
    setSessionLoading(true);
    setSessionError("");

    async function initSession() {
      try {
        const data = await billingService.createUpiPaymentSession(bill.id);
        if (isMounted) {
          setSession(data);
          setSessionLoading(false);
        }
      } catch (err) {
        console.warn("Could not initiate dynamic UPI session, falling back to static URI:", err);
        if (isMounted) {
          setSessionError("Direct listener offline. Scanning will still work via standard UPI.");
          setSessionLoading(false);
        }
      }
    }

    initSession();

    return () => {
      isMounted = false;
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [isOpen, bill]);

  // Poller for dynamic session status
  useEffect(() => {
    if (!session || !session.referenceId || isSuccess) {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      return;
    }

    const checkStatus = async () => {
      try {
        const res = await billingService.getUpiSessionStatus(session.referenceId);
        if (res.status === "SUCCESS") {
          setIsSuccess(true);
          setConfirmedUtr(res.utr || session.referenceId);
          if (pollTimerRef.current) clearInterval(pollTimerRef.current);
          if (onSuccess) onSuccess();
        }
      } catch {
        // Silently continue polling
      }
    };

    pollTimerRef.current = setInterval(checkStatus, 2500);

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [session, isSuccess, onSuccess]);

  // Detect when user returns from GPay/BHIM app (window focus & visibility change)
  useEffect(() => {
    if (!isOpen || isSuccess) return;

    const handleFocus = () => {
      if (appLaunched) {
        setReturnedFromApp(true);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && appLaunched) {
        setReturnedFromApp(true);
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isOpen, appLaunched, isSuccess]);

  if (!isOpen || !bill) return null;

  const totalAmount = Number(bill.total_amount || 0);
  const baseVpa = customVpa.trim() || session?.vpa || contextVpa || "9525621552@upi";
  const effectiveVpa = baseVpa;
  const effectiveName = session?.payeeName || contextSocietyName || "Vastu Heights CHS";

  const effectiveQrValue = buildUpiUri({
    vpa: effectiveVpa,
    payeeName: effectiveName,
    amount: totalAmount,
    billId: bill.id,
    flatNumber: bill.flat_number || `Unit ${bill.flat_id}`,
    referenceId: session?.referenceId,
  });

  const appLinks = buildAppUpiLinks({
    vpa: effectiveVpa,
    payeeName: effectiveName,
    amount: totalAmount,
    billId: bill.id,
    flatNumber: bill.flat_number || `Unit ${bill.flat_id}`,
    referenceId: session?.referenceId,
  });

  const handleCopyVpa = () => {
    navigator.clipboard.writeText(effectiveVpa);
    setCopiedVpa(true);
    setTimeout(() => setCopiedVpa(false), 2000);
  };

  const handleCopyRef = () => {
    if (!session?.referenceId) return;
    navigator.clipboard.writeText(session.referenceId);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2000);
  };

  // Recommended Approach: Copies UPI ID to clipboard & opens the selected app
  const handleCopyAndLaunchApp = (appName, appDeepLink) => {
    navigator.clipboard.writeText(effectiveVpa);
    setCopiedVpa(true);
    setAppLaunched(true);
    setLaunchedAppName(appName);
    setReturnedFromApp(true);
    setConfirmError("");

    // Try opening app via deep link
    window.location.href = appDeepLink;
  };

  // Download QR Code as PNG image to phone Photos / Gallery
  const handleDownloadQr = () => {
    try {
      const svgElement = document.getElementById("upi-qr-svg");
      if (!svgElement) return;
      const serializer = new XMLSerializer();
      const svgString = serializer.serializeToString(svgElement);
      const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
      const URL = window.URL || window.webkitURL || window;
      const blobURL = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 400;
        canvas.height = 400;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, 400, 400);
        ctx.drawImage(img, 20, 20, 360, 360);
        const png = canvas.toDataURL("image/png");
        const downloadLink = document.createElement("a");
        downloadLink.download = `VastuLedger_UPI_QR_Bill_${bill?.id || "pay"}.png`;
        downloadLink.href = png;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
        setQrSavedSuccess(true);
        setTimeout(() => setQrSavedSuccess(false), 3500);
      };
      img.src = blobURL;
    } catch (err) {
      console.error("Could not save QR code:", err);
    }
  };

  // Submit a payment claim for verification
  const handleConfirmUtr = async (utrToSubmit) => {
    const cleanUtr = String(utrToSubmit || confirmUtrInput).trim().replace(/[^a-zA-Z0-9]/g, "");
    if (!cleanUtr || cleanUtr.length < 10) {
      setConfirmError("Please enter a valid 10 to 22-digit UPI UTR / Bank Reference Number.");
      return;
    }

    setConfirmSubmitting(true);
    setConfirmError("");

    try {
      if (session?.referenceId) {
        await billingService.confirmUpiSession({
          referenceId: session.referenceId,
          utr: cleanUtr,
        });
      } else {
        await billingService.submitUtr({
          billId: bill.id,
          utr: cleanUtr,
          amount: totalAmount,
        });
      }

      setManualSubmittedSuccess(true);
      setConfirmedUtr(cleanUtr);
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (onSuccess) onSuccess();
    } catch (err) {
      setConfirmError(err.response?.data?.message || err.response?.data?.detail || err.message || "Failed to confirm payment reference");
    } finally {
      setConfirmSubmitting(false);
    }
  };

  const handleManualSubmitUtr = async (e) => {
    e.preventDefault();
    setManualError("");

    const cleanUtr = manualUtr.trim();
    if (!cleanUtr || cleanUtr.length < 10) {
      setManualError("Please enter a valid 10 to 22-digit UPI UTR / Bank Reference Number.");
      return;
    }

    setManualSubmitting(true);
    try {
      if (session?.referenceId) {
        await billingService.confirmUpiSession({
          referenceId: session.referenceId,
          utr: cleanUtr,
        });
        setManualSubmittedSuccess(true);
        setConfirmedUtr(cleanUtr);
      } else {
        await billingService.submitUtr({
          billId: bill.id,
          utr: cleanUtr,
          amount: totalAmount,
        });
        setManualSubmittedSuccess(true);
      }
      if (onSuccess) onSuccess();
    } catch (err) {
      setManualError(err.response?.data?.message || err.response?.data?.detail || err.message || "Failed to submit UTR reference");
    } finally {
      setManualSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          transition={{ type: "spring", damping: 26, stiffness: 320 }}
          className="relative w-full sm:max-w-lg bg-[var(--bg-card)] border-t sm:border border-[var(--border-glass)] rounded-t-[32px] sm:rounded-3xl shadow-[0_-12px_48px_rgba(0,0,0,0.5)] sm:shadow-2xl overflow-hidden text-[var(--text-primary)] transition-all max-h-[94vh] flex flex-col"
        >
          {/* Mobile Bottom Sheet Pull Handle */}
          <div className="w-12 h-1.5 rounded-full bg-slate-400/30 dark:bg-slate-600/40 mx-auto my-2.5 sm:hidden shrink-0" />

          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 sm:py-5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/60">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-[#14B8A6]/10 border border-[#14B8A6]/20 text-[#14B8A6]">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Direct Sovereign UPI Gateway
                  </h3>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#14B8A6]/20 text-[#14B8A6] uppercase tracking-wider">
                    0% MDR Fee
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Bill #{bill.id} • Flat {bill.flat_number || bill.flat_id} • {bill.billing_cycle || "Current Cycle"}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Instant Auto-Settled Confirmation State */}
          {isSuccess ? (
            <div className="p-8 text-center space-y-4">
              <motion.div
                initial={{ scale: 0.5, rotate: -20 }}
                animate={{ scale: 1, rotate: 0 }}
                className="w-16 h-16 mx-auto rounded-full bg-[#14B8A6]/20 border-2 border-[#14B8A6] flex items-center justify-center text-[#14B8A6] shadow-lg shadow-[#14B8A6]/20"
              >
                <ShieldCheck className="w-9 h-9" />
              </motion.div>
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#14B8A6]/15 text-[#14B8A6] border border-[#14B8A6]/30">
                  <Sparkles className="w-3.5 h-3.5" /> Reconciled & Chained to Ledger
                </span>
                <h4 className="text-xl font-bold text-slate-900 dark:text-white pt-2">
                  Payment of {formatINR(totalAmount)} Settled!
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Bill #{bill.id} has been marked as PAID. Transaction is cryptographically chained into the tamper-proof ledger and receipt is ready.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs font-mono space-y-1 text-left max-w-sm mx-auto">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Reference ID:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-200 truncate max-w-[180px]">
                    {session?.referenceId || "Direct"}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Bank UTR:</span>
                  <span className="font-semibold text-[#14B8A6]">{confirmedUtr}</span>
                </div>
              </div>

              <div className="pt-2">
                <button
                  onClick={onClose}
                  className="w-full py-3 rounded-xl font-semibold bg-[#14B8A6] hover:bg-[#0D9488] text-white transition text-sm shadow-md shadow-[#14B8A6]/20 cursor-pointer"
                >
                  Done & Return to Ledger
                </button>
              </div>
            </div>
          ) : manualSubmittedSuccess ? (
            /* Manual UTR Submitted State */
            <div className="p-8 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-[#F59E0B]/20 border border-[#F59E0B]/40 flex items-center justify-center text-[#F59E0B]">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xl font-bold text-slate-900 dark:text-white">
                  UTR Reference Submitted
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto">
                  UTR <span className="font-mono font-medium text-[#F59E0B]">{confirmedUtr || manualUtr}</span> for {formatINR(totalAmount)} has been submitted and is awaiting verification. The bill remains unpaid until payment is verified.
                </p>
              </div>
              <div className="pt-4">
                <button
                  onClick={onClose}
                  className="w-full py-2.5 rounded-xl font-medium bg-[#14B8A6] hover:bg-[#0D9488] text-white transition text-sm shadow-md shadow-[#14B8A6]/20 cursor-pointer"
                >
                  Done & Return
                </button>
              </div>
            </div>
          ) : (
            /* Main Payment View */
            <div className="p-6 space-y-4 overflow-y-auto">
              {/* Tab Navigation */}
              <div className="flex p-1 rounded-xl bg-black/5 dark:bg-white/5 border border-[var(--border-subtle)] text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setActiveTab("instant")}
                  className={`flex-1 py-1.5 rounded-lg transition flex items-center justify-center gap-1.5 ${
                    activeTab === "instant"
                      ? "bg-[var(--bg-card)] text-slate-900 dark:text-white shadow-sm font-semibold"
                      : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5 text-[#14B8A6]" />
                  Pay with UPI App / QR
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("manual")}
                  className={`flex-1 py-1.5 rounded-lg transition flex items-center justify-center gap-1.5 ${
                    activeTab === "manual"
                      ? "bg-[var(--bg-card)] text-slate-900 dark:text-white shadow-sm font-semibold"
                      : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <Check className="w-3.5 h-3.5 text-[#F59E0B]" />
                  Enter UTR Manually
                </button>
              </div>

              {activeTab === "instant" ? (
                <>
                  {/* Amount & Society VPA Banner */}
                  <div className="p-4 rounded-2xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-center space-y-2">
                    <span className="text-[11px] font-semibold tracking-wider uppercase text-[#14B8A6] flex items-center justify-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5" /> Direct Bank-to-Bank Transfer
                    </span>
                    <div className="text-3xl font-extrabold font-mono text-slate-900 dark:text-white tabular-numbers">
                      {formatINR(totalAmount)}
                    </div>

                    {/* VPA Display with Copy & Custom Test Option */}
                    <div className="flex items-center justify-center gap-2 pt-0.5">
                      {isEditingVpa ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={customVpa}
                            onChange={(e) => setCustomVpa(e.target.value)}
                            placeholder="e.g. society@icici"
                            className="px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-input)] text-xs font-mono text-slate-900 dark:text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setIsEditingVpa(false)}
                            className="px-2 py-1 rounded bg-[#14B8A6] text-white text-[10px] font-bold"
                          >
                            Set
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-slate-700 dark:text-slate-300 bg-black/5 dark:bg-white/5 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] truncate max-w-[220px]">
                            {effectiveVpa}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyVpa}
                            className="p-1.5 text-slate-500 hover:text-[#14B8A6] dark:text-slate-400 rounded-md transition cursor-pointer"
                            title="Copy UPI ID"
                          >
                            {copiedVpa ? <Check className="w-4 h-4 text-[#14B8A6]" /> : <Copy className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsEditingVpa(true)}
                            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            title="Change UPI ID for testing"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 1-Tap UPI App Triggers (Auto-copies VPA & launches app) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Tap Your App to Pay:
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowBhimHelp(!showBhimHelp)}
                        className="text-[11px] text-[#F59E0B] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Info className="w-3 h-3" />
                        Why does BHIM show error?
                      </button>
                    </div>

                    {/* Explanatory Callout for BHIM error */}
                    {showBhimHelp && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-slate-700 dark:text-slate-300 space-y-1"
                      >
                        <span className="font-bold text-[#F59E0B] block">
                          NPCI Security Rule: "This request type is not supported"
                        </span>
                        <p>
                          BHIM & GPay intentionally block web links with pre-filled amounts into personal/society savings accounts to prevent phishing.
                        </p>
                        <p className="font-medium text-slate-900 dark:text-white pt-1">
                          👉 <strong>How to pay 100% successfully:</strong>
                        </p>
                        <ol className="list-decimal pl-4 space-y-0.5 text-[10px]">
                          <li>Tap any button below (it copies the UPI ID automatically).</li>
                          <li>In BHIM/GPay, tap <strong>"Pay to UPI ID"</strong> and paste.</li>
                          <li>Or <strong>scan the QR code</strong> below with your UPI app scanner!</li>
                        </ol>
                      </motion.div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyAndLaunchApp("Google Pay", appLinks.gpayP2P)}
                        className="p-3 rounded-xl border border-[var(--border-subtle)] hover:border-blue-500/50 bg-black/5 dark:bg-white/5 hover:bg-blue-500/10 transition flex flex-col items-center justify-center gap-1 text-center cursor-pointer group"
                      >
                        <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-blue-400">
                          Google Pay
                        </span>
                        <span className="text-[9px] text-slate-400">Copy & Open</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyAndLaunchApp("Amazon Pay", appLinks.amazonpayP2P)}
                        className="p-3 rounded-xl border border-[var(--border-subtle)] hover:border-amber-500/50 bg-black/5 dark:bg-white/5 hover:bg-amber-500/10 transition flex flex-col items-center justify-center gap-1 text-center cursor-pointer group"
                      >
                        <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-amber-400">
                          Amazon Pay
                        </span>
                        <span className="text-[9px] text-slate-400">Copy & Open</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyAndLaunchApp("BHIM UPI", appLinks.bhimP2P)}
                        className="p-3 rounded-xl border border-[var(--border-subtle)] hover:border-emerald-500/50 bg-black/5 dark:bg-white/5 hover:bg-emerald-500/10 transition flex flex-col items-center justify-center gap-1 text-center cursor-pointer group"
                      >
                        <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-emerald-400">
                          BHIM UPI
                        </span>
                        <span className="text-[9px] text-slate-400">Copy & Open</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyAndLaunchApp("UPI App", appLinks.p2pUniversal)}
                        className="p-3 rounded-xl border border-[var(--border-subtle)] hover:border-sky-500/50 bg-black/5 dark:bg-white/5 hover:bg-sky-500/10 transition flex flex-col items-center justify-center gap-1 text-center cursor-pointer group"
                      >
                        <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-sky-400">
                          Any UPI App
                        </span>
                        <span className="text-[9px] text-slate-400">App Chooser</span>
                      </button>
                    </div>
                  </div>

                  {/* Post-Launch & App Return Confirmation Card */}
                  {(appLaunched || returnedFromApp) && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                        <div>
                          <h5 className="text-xs font-bold text-slate-900 dark:text-white">
                            Opened {launchedAppName}
                          </h5>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                            UPI ID <span className="font-mono font-bold text-[#F59E0B]">{effectiveVpa}</span> was copied. Once paid, paste your 12-digit UPI UTR from your receipt below to submit it for verification.
                          </p>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={22}
                          value={confirmUtrInput}
                          onChange={(e) => setConfirmUtrInput(e.target.value.replace(/[^a-zA-Z0-9]/g, ""))}
                          placeholder="e.g. 412306789012"
                          className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-input)] text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-[#F59E0B]"
                        />
                        <button
                          type="button"
                          disabled={confirmSubmitting || !confirmUtrInput}
                          onClick={() => handleConfirmUtr()}
                          className="px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-[#0B0F17] font-bold text-xs flex items-center gap-1.5 transition shadow-sm cursor-pointer"
                        >
                          {confirmSubmitting ? "Submitting..." : "Submit for Verification"}
                        </button>
                      </div>

                      {confirmError && (
                        <div className="text-[11px] text-[#E11D48] flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{confirmError}</span>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {/* QR Code Section (100% Supported by NPCI for scanning!) */}
                  <div className="p-4 rounded-2xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] flex flex-col sm:flex-row items-center gap-5">
                    <div className="p-3 bg-white rounded-2xl shadow-md shrink-0">
                      {sessionLoading ? (
                        <div className="w-[120px] h-[120px] flex flex-col items-center justify-center text-slate-400 gap-2">
                          <RefreshCw className="w-6 h-6 animate-spin text-[#14B8A6]" />
                          <span className="text-[10px] font-medium">Generating QR...</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center">
                          <QRCodeSVG
                            id="upi-qr-svg"
                            value={effectiveQrValue}
                            size={120}
                            level="M"
                            includeMargin={false}
                          />
                        </div>
                      )}
                    </div>
                    <div className="space-y-2 text-center sm:text-left flex-1 min-w-0">
                      <div>
                        <span className="text-[11px] font-semibold text-[#14B8A6] flex items-center justify-center sm:justify-start gap-1">
                          <QrCode className="w-3.5 h-3.5" /> Scan QR (100% NPCI Approved)
                        </span>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          QR scanning is never blocked by GPay or BHIM because it is classified as User-Present transfer.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleDownloadQr}
                        className="w-full py-2 px-3 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/30 text-teal-600 dark:text-teal-400 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        {qrSavedSuccess ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Saved! Open Scanner & Select Gallery</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5 text-[#14B8A6]" />
                            <span>Save QR to Phone (Scan via Gallery)</span>
                          </>
                        )}
                      </button>

                      {session?.referenceId && (
                        <div className="flex items-center justify-center sm:justify-start gap-1.5 text-[10px] text-slate-500 font-mono">
                          <span>Ref: {session.referenceId}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Radar Polling Tracker */}
                  <div className="p-3 rounded-xl bg-black/5 dark:bg-white/5 border border-[var(--border-subtle)] flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#14B8A6] opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#14B8A6]"></span>
                      </span>
                      <span className="text-slate-600 dark:text-slate-300 font-medium text-[11px]">
                        Awaiting verified payment confirmation...
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500">
                      <Clock className="w-3 h-3" />
                      <span>Valid 30 mins</span>
                    </div>
                  </div>

                  {sessionError && (
                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/20 text-[#F59E0B] text-xs">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{sessionError}</span>
                    </div>
                  )}

                  {/* Close checkout */}
                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="flex-1 py-2.5 rounded-xl border border-[var(--border-subtle)] text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5 transition text-xs font-semibold cursor-pointer"
                    >
                      Close Window
                    </button>


                  </div>
                </>
              ) : (
                /* Manual UTR Submission Form */
                <form onSubmit={handleManualSubmitUtr} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Confirm Bank Reference (10-22 Digit UPI UTR / RRN)
                    </label>
                    <input
                      type="text"
                      maxLength={22}
                      value={manualUtr}
                      onChange={(e) => setManualUtr(e.target.value.replace(/[^a-zA-Z0-9]/g, ""))}
                      placeholder="e.g. 412306789012"
                      required
                      className="w-full px-4 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-input)] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono text-sm focus:outline-none focus:border-[#F59E0B] transition"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Found in your GPay / PhonePe / BHIM receipt under transaction details after transferring {formatINR(totalAmount)} to <span className="font-mono text-slate-700 dark:text-slate-300">{effectiveVpa}</span>.
                    </p>
                  </div>

                  {manualError && (
                    <div className="flex items-center gap-2 p-3 rounded-xl bg-[#E11D48]/10 border border-[#E11D48]/20 text-[#E11D48] text-xs">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{manualError}</span>
                    </div>
                  )}

                  <div className="flex gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab("instant")}
                      className="flex-1 py-2.5 rounded-xl border border-[var(--border-subtle)] text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5 transition text-sm font-medium cursor-pointer"
                    >
                      Back to UPI Apps
                    </button>
                    <button
                      type="submit"
                      disabled={manualSubmitting || !manualUtr}
                      className="flex-1 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-[#0B0F17] font-semibold transition text-sm flex items-center justify-center gap-2 shadow-md shadow-[#F59E0B]/20 cursor-pointer"
                    >
                      {manualSubmitting ? "Submitting..." : "Submit for Verification"}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

export default UpiPaymentModal;