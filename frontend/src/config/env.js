const getApiBaseUrl = () => {
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL;
  }
  if (typeof window !== "undefined") {
    const saved = localStorage.getItem("vl_api_base_url");
    if (saved) return saved;

    // Inside Android native app (Capacitor runs on https://localhost or capacitor://)
    const isCapacitorNative =
      window.location.protocol === "capacitor:" ||
      (window.location.hostname === "localhost" && !window.location.port);

    if (isCapacitorNative) {
      // Connect to the host PC's Wi-Fi IP (10.59.142.130) or localhost via ADB reverse
      // Using 10.59.142.130 works both over Wi-Fi and USB
      return "http://10.59.142.130:5000/api";
    }
  }
  return "/api";
};

export const ENV = {
  API_BASE_URL: getApiBaseUrl(),
  APP_NAME: "VastuLedger",
  VERSION: "2026.1.0",
  SOCIETY_DEFAULTS: {
    NAME: "Vastu Heights Co-operative Housing Society",
    REG_NO: "MAH/PUN/RWA/2026/411045",
    CITY: "Pune, Maharashtra",
    UPI_VPA: "9525621552@upi",
  },
  DEFAULT_FEATURES: {
    FEATURE_3D_TOWER_VIEW: true,
    FEATURE_RESIDENT_UPI_SELF_REPORT: true,
    FEATURE_PUBLIC_VENDOR_RECEIPTS: true,
  },
};
