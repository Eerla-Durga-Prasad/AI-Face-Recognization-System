import { NextRequest, NextResponse } from "next/server";
import { getAnonServerClient, validateSupabaseServerEnv } from "@/lib/supabase-server";
import { classifyAuthError } from "@/lib/auth-errors";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";
    const rate = checkRateLimit(`reset-pw:${ip}`, 5, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many password reset requests. Please wait a minute and try again." },
        { status: 429 }
      );
    }

    const envCheck = validateSupabaseServerEnv();
    if (!envCheck.ok) {
      return NextResponse.json(
        { error: envCheck.error, code: envCheck.code },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please provide a valid email address" },
        { status: 400 }
      );
    }

    const supabase = getAnonServerClient();
    const origin =
      request.headers.get("origin") ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      new URL(request.url).origin;

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/reset-password`,
    });

    if (error) {
      const classified = classifyAuthError(error, "Unable to send password reset email.");
      return NextResponse.json(
        { error: classified.message, code: classified.code },
        { status: classified.status }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Password reset email sent if an account exists for this address.",
    });
  } catch (error) {
    const classified = classifyAuthError(error, "Unable to process password reset right now.");
    console.error("Error in reset-password:", classified.code);
    return NextResponse.json(
      { error: classified.message, code: classified.code },
      { status: classified.status >= 400 ? classified.status : 500 }
    );
  }
}
