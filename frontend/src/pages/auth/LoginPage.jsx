import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router";
import { motion } from "motion/react";
import { Building2, Lock, Mail, ArrowRight, AlertCircle, Sun, Moon, Server, Settings2, Check } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";
import { useTheme } from "../../context/ThemeContext.jsx";
import { ENV } from "../../config/env.js";

export function LoginPage() {
  const { login } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => {
    return (typeof window !== "undefined" && localStorage.getItem("vl_api_base_url")) || ENV.API_BASE_URL;
  });
  const [savedSuccess, setSavedSuccess] = useState(false);

  const from = location.state?.from?.pathname || "/";

  const handleSaveServerUrl = (urlToSave) => {
    const finalUrl = (urlToSave || serverUrl).trim().replace(/\/+$/, "");
    localStorage.setItem("vl_api_base_url", finalUrl);
    setServerUrl(finalUrl);
    setSavedSuccess(true);
    setError("");
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      await login({ email, password });
      navigate(from, { replace: true });
    } catch (err) {
      const msg = err.response?.data?.message || err.response?.data?.detail || err.message || "Invalid email or password";
      setError(msg);
      if (err.code === "ERR_NETWORK" || msg.toLowerCase().includes("network error") || !err.response) {
        setShowServerConfig(true);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-center py-12 sm:px-6 lg:px-8 relative overflow-hidden transition-colors duration-200">
      {/* Background Architectural Glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-[#F59E0B]/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-[#14B8A6]/10 rounded-full blur-3xl pointer-events-none" />

      {/* Floating Controls: Theme Switcher & Server Config */}
      <div className="absolute top-6 right-6 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setShowServerConfig((prev) => !prev)}
          className="p-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shadow-md transition flex items-center gap-1.5 text-xs font-mono"
          title="Configure API Server Host"
        >
          <Settings2 className="w-4 h-4 text-[#14B8A6]" />
          <span className="hidden sm:inline">Server</span>
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          className="p-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shadow-md transition"
          title={isDark ? "Switch to Limestone Light" : "Switch to Obsidian Dark"}
        >
          {isDark ? <Sun className="w-4 h-4 text-[#F59E0B]" /> : <Moon className="w-4 h-4 text-slate-700" />}
        </button>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center relative z-10 space-y-3">
        <div className="w-14 h-14 mx-auto rounded-3xl bg-gradient-to-br from-[#F59E0B] to-[#D97706] flex items-center justify-center text-[#0B0F17] shadow-2xl shadow-[#F59E0B]/30">
          <Building2 className="w-8 h-8" />
        </div>
        <h1 className="font-heading font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white">
          Vastu<span className="text-[#F59E0B]">Ledger</span>
        </h1>
        <p className="text-xs font-mono text-[#14B8A6] uppercase tracking-wider font-semibold">
          Enterprise Indian RWA Financial & Compliance OS
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md relative z-10 px-4">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-panel rounded-3xl p-6 sm:p-8 shadow-2xl border border-[var(--border-glass)] space-y-6"
        >
          {error && (
            <div className="space-y-2 p-3.5 rounded-xl bg-[#E11D48]/10 border border-[#E11D48]/20 text-[#E11D48] text-xs">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="font-medium">{error}</span>
              </div>
              {error.toLowerCase().includes("network error") && (
                <p className="text-[11px] text-slate-600 dark:text-slate-400 pl-6">
                  Cannot connect to <span className="font-mono text-[#F59E0B]">{serverUrl}</span>. Check server settings below.
                </p>
              )}
            </div>
          )}

          {/* Collapsible Server Host Config Panel */}
          {showServerConfig && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[#14B8A6]/30 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14B8A6]">
                  <Server className="w-3.5 h-3.5" />
                  <span>Backend API Server Endpoint</span>
                </div>
                {savedSuccess && (
                  <span className="flex items-center gap-1 text-[11px] text-emerald-500 font-medium">
                    <Check className="w-3 h-3" /> Saved!
                  </span>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="http://10.59.142.130:5000/api"
                  className="flex-1 px-3 py-2 text-xs font-mono rounded-xl bg-[var(--bg-surface)] border border-[var(--border-input)] text-slate-900 dark:text-white focus:outline-none focus:border-[#14B8A6]"
                />
                <button
                  type="button"
                  onClick={() => handleSaveServerUrl()}
                  className="px-3 py-2 text-xs font-semibold rounded-xl bg-[#14B8A6] text-black hover:bg-[#0D9488] transition shrink-0"
                >
                  Apply
                </button>
              </div>

              {/* One-click presets */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Quick Presets:</span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSaveServerUrl("http://10.0.2.2:5000/api")}
                    className="px-2 py-1 text-[10px] font-mono rounded-lg bg-black/5 dark:bg-white/5 hover:bg-[#F59E0B]/20 border border-[var(--border-subtle)] text-slate-700 dark:text-slate-300 transition"
                  >
                    Emulator (10.0.2.2)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveServerUrl("http://10.59.142.130:5000/api")}
                    className="px-2 py-1 text-[10px] font-mono rounded-lg bg-black/5 dark:bg-white/5 hover:bg-[#14B8A6]/20 border border-[var(--border-subtle)] text-slate-700 dark:text-slate-300 transition"
                  >
                    Local Wi-Fi (10.59.142.130)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveServerUrl("http://localhost:5000/api")}
                    className="px-2 py-1 text-[10px] font-mono rounded-lg bg-black/5 dark:bg-white/5 hover:bg-black/10 border border-[var(--border-subtle)] text-slate-700 dark:text-slate-300 transition"
                  >
                    USB ADB (localhost)
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Official RWA Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@vastuledger.in"
                  required
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-input)] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-[#F59E0B] transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-input)] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-[#F59E0B] transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-[#0B0F17] font-semibold transition text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#F59E0B]/20"
            >
              {loading ? "Authenticating..." : "Sign In to Portal"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

        </motion.div>
      </div>
    </div>
  );
}

export default LoginPage;