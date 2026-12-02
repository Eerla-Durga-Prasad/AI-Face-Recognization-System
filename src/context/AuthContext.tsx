"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
  setSupabaseRuntimeConfig,
  supabase,
} from "@/lib/supabase";
import { classifyAuthError } from "@/lib/auth-errors";
import type { User, Session } from "@supabase/supabase-js";
import type { Profile } from "@/types";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  profile: Profile | null;
  faceVerified: boolean;
  authConfigError: string | null;
  signIn: (
    email: string,
    password: string
  ) => Promise<{ data?: any; error: any }>;
  signUp: (
    email: string,
    password: string,
    metadata: { full_name: string; confirm_password?: string }
  ) => Promise<{
    data?: any;
    error: any;
    requiresEmailVerification?: boolean;
    message?: string;
  }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updatePassword: (newPassword: string) => Promise<{ error: any }>;
  setFaceVerified: (verified: boolean) => void;
}

const STORAGE_KEY = "facetrack_face_verified";

function getStoredFaceVerified(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function setStoredFaceVerified(value: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (value) {
      sessionStorage.setItem(STORAGE_KEY, "true");
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  profile: null,
  faceVerified: false,
  authConfigError: null,
  signIn: async () => ({ data: null, error: null }),
  signUp: async () => ({ data: null, error: null }),
  signOut: async () => {},
  refreshProfile: async () => {},
  updatePassword: async () => ({ error: null }),
  setFaceVerified: () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [faceVerified, setFaceVerifiedState] = useState(false);
  const [authConfigError, setAuthConfigError] = useState<string | null>(null);

  const ensureClientConfigured = useCallback(async (): Promise<boolean> => {
    if (isSupabaseConfigured()) {
      setAuthConfigError(null);
      return true;
    }

    try {
      const res = await fetch("/api/auth/config", { cache: "no-store" });
      if (res.ok) {
        const cfg = await res.json();
        if (cfg.configured && cfg.url && cfg.anonKey) {
          const applied = setSupabaseRuntimeConfig(cfg.url, cfg.anonKey);
          if (applied) {
            setAuthConfigError(null);
            return true;
          }
        }
        setAuthConfigError(
          cfg.error ||
            "Supabase is not configured. Verify NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
        );
        return false;
      }
    } catch {
      // ignore fetch error during config probe
    }

    setAuthConfigError(
      "Supabase connection is not configured. Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
    return false;
  }, []);

  const loadProfileForUser = useCallback(async (authUser: User | null) => {
    if (!authUser) {
      setProfile(null);
      return;
    }

    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", authUser.id)
        .maybeSingle();

      if (!error && data) {
        setProfile(data as Profile);
        return;
      }
    } catch (err) {
      console.error("Profile fetch warning:", err);
    }

    setProfile({
      id: authUser.id,
      full_name:
        (authUser.user_metadata?.full_name as string) ||
        authUser.email?.split("@")[0] ||
        "User",
      email: authUser.email || "",
      role: "student",
      avatar_url: null,
      phone: null,
      created_at: authUser.created_at,
      updated_at: authUser.created_at,
    });
  }, []);

  useEffect(() => {
    setFaceVerifiedState(getStoredFaceVerified());
  }, []);

  useEffect(() => {
    let mounted = true;
    let subscription: { unsubscribe: () => void } | null = null;

    const initAuth = async () => {
      try {
        const configured = await ensureClientConfigured();
        if (!mounted || !configured) {
          if (mounted) setLoading(false);
          return;
        }

        const client = getSupabaseBrowserClient();
        const {
          data: { session: initialSession },
        } = await client.auth.getSession();

        if (!mounted) return;
        setSession(initialSession);
        setUser(initialSession?.user ?? null);
        await loadProfileForUser(initialSession?.user ?? null);

        const listener = client.auth.onAuthStateChange(
          async (_event, nextSession) => {
            if (!mounted) return;
            setSession(nextSession);
            setUser(nextSession?.user ?? null);
            await loadProfileForUser(nextSession?.user ?? null);
            setLoading(false);
          }
        );
        subscription = listener.data.subscription;
      } catch (err) {
        console.error("Auth initialization error:", err);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    initAuth();

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, [ensureClientConfigured, loadProfileForUser]);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await loadProfileForUser(user);
  }, [user, loadProfileForUser]);

  const signIn = async (email: string, password: string) => {
    try {
      const configured = await ensureClientConfigured();
      if (!configured) {
        const classified = classifyAuthError({ code: "supabase_not_configured" });
        return { data: null, error: classified };
      }

      const client = getSupabaseBrowserClient();
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        const classified = classifyAuthError(error, "Invalid email or password.");
        return { data: null, error: classified };
      }

      if (data?.user) {
        setSession(data.session);
        setUser(data.user);
        await loadProfileForUser(data.user);
      }
      return { data, error: null };
    } catch (err: any) {
      const classified = classifyAuthError(err, "Unable to sign in.");
      return { data: null, error: classified };
    }
  };

  const signUp = async (
    email: string,
    password: string,
    metadata: { full_name: string; confirm_password?: string }
  ) => {
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: metadata.full_name,
          email: email.trim().toLowerCase(),
          password,
          confirmPassword: metadata.confirm_password ?? password,
        }),
      });

      const payload = await res.json().catch(() => ({}));

      if (!res.ok) {
        const classified = classifyAuthError(
          {
            message: payload.error,
            code: payload.code,
            status: res.status,
          },
          "Unable to create account."
        );
        return { data: null, error: classified };
      }

      if (payload.session?.access_token && payload.session?.refresh_token) {
        const configured = await ensureClientConfigured();
        if (configured) {
          const client = getSupabaseBrowserClient();
          const { data: sessionData, error: sessionErr } =
            await client.auth.setSession({
              access_token: payload.session.access_token,
              refresh_token: payload.session.refresh_token,
            });
          if (!sessionErr && sessionData.session) {
            setSession(sessionData.session);
            setUser(sessionData.session.user);
            await loadProfileForUser(sessionData.session.user);
          }
        }
      }

      return {
        data: { user: payload.user, session: payload.session },
        error: null,
        requiresEmailVerification: Boolean(payload.requiresEmailVerification),
        message: payload.message,
      };
    } catch (err: any) {
      const classified = classifyAuthError(err, "Unable to create account.");
      return { data: null, error: classified };
    }
  };

  const signOut = async () => {
    if (isSupabaseConfigured()) {
      await getSupabaseBrowserClient().auth.signOut();
    }
    setUser(null);
    setSession(null);
    setProfile(null);
    setFaceVerifiedState(false);
    setStoredFaceVerified(false);
  };

  const updatePassword = async (newPassword: string) => {
    if (!isSupabaseConfigured()) {
      return { error: classifyAuthError({ code: "supabase_not_configured" }) };
    }
    const { error } = await getSupabaseBrowserClient().auth.updateUser({
      password: newPassword,
    });
    return { error: error ? classifyAuthError(error) : null };
  };

  const setFaceVerified = (verified: boolean) => {
    setFaceVerifiedState(verified);
    setStoredFaceVerified(verified);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        profile,
        faceVerified,
        authConfigError,
        signIn,
        signUp,
        signOut,
        refreshProfile,
        updatePassword,
        setFaceVerified,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
