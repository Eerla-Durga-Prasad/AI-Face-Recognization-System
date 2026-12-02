import { createClient, SupabaseClient } from "@supabase/supabase-js";

const PLACEHOLDER_TOKENS = [
  "placeholder.supabase.co",
  "your-project.supabase.co",
  "placeholder-anon-key",
  "your-anon-key-here",
];

let browserClientInstance: SupabaseClient | null = null;
let runtimeUrl = "";
let runtimeAnonKey = "";

export function isValidSupabaseConfigValues(url: string, anonKey: string): boolean {
  const cleanUrl = url.trim().replace(/\/+$/, "");
  const cleanKey = anonKey.trim();

  if (!cleanUrl || !cleanKey) return false;
  if (
    PLACEHOLDER_TOKENS.some(
      (token) =>
        cleanUrl.toLowerCase().includes(token) ||
        cleanKey.toLowerCase().includes(token)
    )
  ) {
    return false;
  }

  try {
    const parsed = new URL(cleanUrl);
    return (
      parsed.protocol === "https:" ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1"
    );
  } catch {
    return false;
  }
}

export function getConfiguredSupabaseParams(): { url: string; anonKey: string } | null {
  const envUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const envKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();

  if (isValidSupabaseConfigValues(envUrl, envKey)) {
    return { url: envUrl, anonKey: envKey };
  }

  if (isValidSupabaseConfigValues(runtimeUrl, runtimeAnonKey)) {
    return { url: runtimeUrl, anonKey: runtimeAnonKey };
  }

  return null;
}

export function isSupabaseConfigured(): boolean {
  return getConfiguredSupabaseParams() !== null;
}

/**
 * Sets runtime Supabase client credentials (fetched from /api/auth/config if build-time
 * NEXT_PUBLIC_* vars were omitted) and resets the cached client instance if changed.
 */
export function setSupabaseRuntimeConfig(url: string, anonKey: string): boolean {
  const cleanUrl = url.trim().replace(/\/+$/, "");
  const cleanKey = anonKey.trim();

  if (!isValidSupabaseConfigValues(cleanUrl, cleanKey)) {
    return false;
  }

  if (runtimeUrl !== cleanUrl || runtimeAnonKey !== cleanKey) {
    runtimeUrl = cleanUrl;
    runtimeAnonKey = cleanKey;
    browserClientInstance = null;
  }
  return true;
}

/**
 * Returns a Supabase client for browser/client-side use.
 * Never falls back to a dead placeholder domain in production requests.
 */
export const getSupabaseBrowserClient = (): SupabaseClient => {
  if (browserClientInstance) {
    return browserClientInstance;
  }

  const configured = getConfiguredSupabaseParams();
  if (!configured) {
    throw new Error(
      "Supabase is not configured. Missing valid NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }

  browserClientInstance = createClient(configured.url, configured.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return browserClientInstance;
};

/**
 * Retrieves current session access token on the client for authenticated API requests.
 */
export async function getAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (!isSupabaseConfigured()) return null;
  const client = getSupabaseBrowserClient();
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * Proxy wrapper so existing `import { supabase } from "@/lib/supabase"` continues
 * to work without executing createClient() at module load time.
 */
export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const client = getSupabaseBrowserClient();
    const value = (client as unknown as Record<string | symbol, unknown>)[prop];
    return typeof value === "function" ? value.bind(client) : value;
  },
});
