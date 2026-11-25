import { useEffect, useState, useCallback } from "react";

export interface AuthUser {
  id: string;
  email?: string;
  user_metadata?: {
    full_name?: string;
    [key: string]: unknown;
  };
}

export const STAFF_TOKEN_KEY = "xgoo_staff_token";

function persistStaffCookie(token: string | null) {
  if (typeof document === "undefined") return;
  if (!token) {
    document.cookie = `${STAFF_TOKEN_KEY}=; path=/; max-age=0; SameSite=Lax`;
    return;
  }
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${STAFF_TOKEN_KEY}=${encodeURIComponent(token)}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax${secure}`;
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchCurrentUser = useCallback(async () => {
    if (typeof window === "undefined") {
      setIsLoading(false);
      return;
    }

    const token = localStorage.getItem(STAFF_TOKEN_KEY);
    if (!token) {
      persistStaffCookie(null);
      setUser(null);
      setIsLoading(false);
      return;
    }

    persistStaffCookie(token);
    try {
      const res = await fetch("/api/auth/me", {
        headers: { Authorization: `Bearer ${token}`, "x-staff-token": token },
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
      } else {
        localStorage.removeItem(STAFF_TOKEN_KEY);
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCurrentUser();
  }, [fetchCurrentUser]);

  const login = useCallback((token: string, authUser: AuthUser) => {
    if (typeof window !== "undefined") {
      localStorage.setItem(STAFF_TOKEN_KEY, token);
      persistStaffCookie(token);
    }
    setUser(authUser);
    setIsLoading(false);
  }, []);

  const logout = useCallback(async () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem(STAFF_TOKEN_KEY);
      persistStaffCookie(null);
    }
    setUser(null);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {}
  }, []);

  return {
    user,
    isLoading,
    isAuthenticated: !!user,
    login,
    logout,
    isLoggingOut: false,
  };
}
