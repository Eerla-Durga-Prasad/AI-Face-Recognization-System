import { NextResponse } from "next/server";
import { validateSupabaseServerEnv } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

/**
 * Exposes non-secret public Supabase client URL and publishable anon key
 * at runtime so client auth stays operational even if NEXT_PUBLIC_* vars were
 * added to the hosting environment after build time.
 * Never returns SUPABASE_SERVICE_ROLE_KEY.
 */
export async function GET() {
  const validation = validateSupabaseServerEnv();
  if (!validation.ok) {
    return NextResponse.json({
      configured: false,
      code: validation.code,
      error: validation.error,
    });
  }

  return NextResponse.json({
    configured: true,
    url: validation.url,
    anonKey: validation.anonKey,
  });
}
