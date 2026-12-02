import { createClient, SupabaseClient } from "@supabase/supabase-js";

let browserClientInstance: SupabaseClient | null = null;

/**
 * Returns a Supabase client for browser/client-side use.
 * Evaluates environment variables at call time, avoiding build-time initialization errors.
 */
export const getSupabaseBrowserClient = (): SupabaseClient => {
  if (browserClientInstance) {
    return browserClientInstance;
  }

  const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const rawAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  const supabaseUrl = rawUrl.replace(/\/+$/, "");

  const url = supabaseUrl || "https://placeholder.supabase.co";
  const key = rawAnonKey || "placeholder-anon-key";

  browserClientInstance = createClient(url, key, {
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
