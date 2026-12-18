import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";
import * as authService from "../services/authService.js";
import { getAccessToken, setAccessToken } from "../services/apiClient.js";

import { resolveTenantUser } from "../utils/tenantIdentity.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [account, setUser] = useState(null);
  const [activeSocietyId, setActiveSocietyId] = useState(null);
  const user = useMemo(() => resolveTenantUser(account, activeSocietyId), [account, activeSocietyId]);

  const selectSociety = useCallback((societyId) => {
    const id = Number(societyId);
    if (!account?.societies?.some(s => Number(s.id) === id)) return;
    localStorage.setItem("vl_active_society_id", String(id));
    setActiveSocietyId(id);
  }, [account]);
  const [isLoading, setIsLoading] = useState(true);

  // Silent session refresh on initial load
  useEffect(() => {
    async function initAuth() {
      try {
        const refreshed = await authService.refreshSession();
        if (refreshed?.accessToken) {
          const profile = await authService.getCurrentUser();
          const saved = Number(localStorage.getItem("vl_active_society_id"));
          const selected = profile.societies?.find(s => Number(s.id) === saved)?.id ?? profile.societies?.[0]?.id;
          if (selected) localStorage.setItem("vl_active_society_id", String(selected));
          else localStorage.removeItem("vl_active_society_id");
          setActiveSocietyId(selected ? Number(selected) : null);
          setUser(profile);
        }
      } catch {
        setUser(null);
        setAccessToken(null);
      } finally {
        setIsLoading(false);
      }
    }

    initAuth();
  }, []);

  const login = useCallback(async ({ email, password }) => {
    setIsLoading(true);
    try {
      const data = await authService.login({ email, password });
      const selected = data.user?.societies?.[0]?.id;
      if (selected) localStorage.setItem("vl_active_society_id", String(selected));
      else localStorage.removeItem("vl_active_society_id");
      setActiveSocietyId(selected ? Number(selected) : null);
      setUser(data.user);
      return data.user;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      setUser(null);
      setActiveSocietyId(null);
      localStorage.removeItem("vl_active_society_id");
    }
  }, []);

  const hasRole = useCallback(
    (...allowedRoles) => {
      if (!user) return false;
      return user.isSuperadmin || allowedRoles.includes(user.role);
    },
    [user]
  );

  const value = {
    user,
    activeSocietyId,
    selectSociety,
    isLoading,
    isAuthenticated: Boolean(user),
    login,
    logout,
    hasRole,
    accessToken: getAccessToken(),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
