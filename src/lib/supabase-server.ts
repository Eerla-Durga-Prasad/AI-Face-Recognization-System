import { createClient, SupabaseClient } from "@supabase/supabase-js";

const PLACEHOLDER_KEY_PATTERNS = [
  "your-service-role-key-here",
  "your-anon-key-here",
  "placeholder",
];

export function getSupabaseEnv(): { url: string; anonKey: string } {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();

  if (!url) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL environment variable is required.");
  }
  if (!anonKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable is required.");
  }

  return { url, anonKey };
}

export function isServiceRoleConfigured(): boolean {
  const rawServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!rawServiceKey) return false;
  return !PLACEHOLDER_KEY_PATTERNS.some((p) =>
    rawServiceKey.toLowerCase().includes(p)
  );
}

/**
 * Server-only Supabase client using SUPABASE_SERVICE_ROLE_KEY.
 * Never exposed to client components. Throws if key is missing or placeholder.
 */
export const getServiceRoleClient = (): SupabaseClient => {
  const { url } = getSupabaseEnv();
  const rawServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!isServiceRoleConfigured()) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing or still set to a placeholder value."
    );
  }

  return createClient(url, rawServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
};

/**
 * Creates a request-scoped Supabase client using the caller's JWT access token.
 * Enforces Row Level Security (RLS) automatically for the signed-in user.
 */
export const getUserScopedClient = (accessToken: string): SupabaseClient => {
  const { url, anonKey } = getSupabaseEnv();
  return createClient(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
};

/**
 * Anonymous server client for public non-PII endpoints (like RPC stats).
 */
export const getAnonServerClient = (): SupabaseClient => {
  const { url, anonKey } = getSupabaseEnv();
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
};
