import { createClient, SupabaseClient } from "@supabase/supabase-js";

const PLACEHOLDER_PATTERNS = [
  "your-service-role-key-here",
  "your-anon-key-here",
  "your-project.supabase.co",
  "placeholder.supabase.co",
  "placeholder",
];

function isPlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  return PLACEHOLDER_PATTERNS.some((p) => lower.includes(p));
}

export function validateSupabaseServerEnv():
  | { ok: true; url: string; anonKey: string }
  | { ok: false; code: "supabase_not_configured" | "invalid_url"; error: string } {
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!url || !anonKey || isPlaceholder(url) || isPlaceholder(anonKey)) {
    return {
      ok: false,
      code: "supabase_not_configured",
      error:
        "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be configured with valid Supabase project credentials.",
    };
  }

  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== "https:" &&
      parsed.hostname !== "localhost" &&
      parsed.hostname !== "127.0.0.1"
    ) {
      return {
        ok: false,
        code: "invalid_url",
        error: "NEXT_PUBLIC_SUPABASE_URL must use https://.",
      };
    }
  } catch {
    return {
      ok: false,
      code: "invalid_url",
      error: "NEXT_PUBLIC_SUPABASE_URL is not a valid URL.",
    };
  }

  return { ok: true, url, anonKey };
}

export function getSupabaseEnv(): { url: string; anonKey: string } {
  const validation = validateSupabaseServerEnv();
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  return { url: validation.url, anonKey: validation.anonKey };
}

export function isServiceRoleConfigured(): boolean {
  const rawServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!rawServiceKey) return false;
  return !isPlaceholder(rawServiceKey);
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
 * Anonymous server client for public non-PII endpoints and Auth flows.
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
