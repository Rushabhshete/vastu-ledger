/**
 * Generate standard NPCI UPI Intent URI for payment.
 *
 * @param {Object} params
 * @param {string} params.vpa - Society UPI ID (e.g. '9525621552@upi')
 * @param {string} params.payeeName - Payee name (e.g. 'Vastu Heights CHS')
 * @param {number|string} params.amount - Amount in INR (e.g. 7590.00)
 * @param {string} [params.billId] - Bill reference number
 * @param {string} [params.flatNumber] - Flat number (e.g. 'A-101')
 * @param {string} [params.referenceId] - Session tracking reference ID
 * @param {string} [params.mc] - Merchant Category Code (e.g. '6513' for Housing Society)
 * @param {boolean} [params.cleanP2P] - If true, omits locked amount to prevent BHIM non-merchant reject
 * @returns {string} Standard UPI URI string
 */
export function buildUpiUri({
  vpa,
  payeeName,
  amount,
  billId,
  flatNumber,
  referenceId = null,
  mc = null,
  cleanP2P = false,
}) {
  const cleanVpa = (vpa || "9525621552@upi").trim();
  const cleanName = encodeURIComponent((payeeName || "Vastu Heights CHS").trim());

  // Clean P2P Intent: omits fixed amount and note to bypass NPCI third-party web intent block
  // on non-merchant savings accounts
  if (cleanP2P) {
    return `upi://pay?pa=${cleanVpa}&pn=${cleanName}&cu=INR`;
  }

  const numAmount = Number(amount || 0).toFixed(2);
  const cleanFlat = flatNumber ? String(flatNumber).replace(/[^a-zA-Z0-9-]/g, "") : "";
  const rawNote = `Maint ${cleanFlat ? `Flat ${cleanFlat}` : ""} Bill ${billId || ""}`.trim().slice(0, 45);
  const note = encodeURIComponent(rawNote);

  let uri = `upi://pay?pa=${cleanVpa}&pn=${cleanName}&am=${numAmount}&cu=INR&tn=${note}`;
  if (referenceId) {
    uri += `&tr=${encodeURIComponent(referenceId)}`;
  }
  if (mc) {
    uri += `&mc=${encodeURIComponent(mc)}`;
  }

  return uri;
}

/**
 * Builds direct app deep links for popular UPI clients.
 */
export function buildAppUpiLinks(params) {
  const standardUri = buildUpiUri(params);
  const p2pUri = buildUpiUri({ ...params, cleanP2P: true });
  const query = standardUri.replace(/^upi:\/\/pay\?/, "");
  const p2pQuery = p2pUri.replace(/^upi:\/\/pay\?/, "");

  return {
    universal: standardUri,
    p2pUniversal: p2pUri,
    gpay: `upi://pay?${query}`,
    gpayP2P: `upi://pay?${p2pQuery}`,
    bhim: `upi://pay?${query}`,
    bhimP2P: `upi://pay?${p2pQuery}`,
    amazonpay: `upi://pay?${query}`,
    amazonpayP2P: `upi://pay?${p2pQuery}`,
    phonepe: `phonepe://pay?${query}`,
    paytm: `paytmmp://pay?${query}`,
  };
}
