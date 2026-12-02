import { NextRequest, NextResponse } from "next/server";
import {
  getAnonServerClient,
  getServiceRoleClient,
  getUserScopedClient,
  isServiceRoleConfigured,
  validateSupabaseServerEnv,
} from "@/lib/supabase-server";
import { classifyAuthError } from "@/lib/auth-errors";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";
    const rate = checkRateLimit(`auth-signup:${ip}`, 12, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: "Too many signup attempts. Please wait a minute and try again.",
          code: "rate_limited",
        },
        { status: 429 }
      );
    }

    const envCheck = validateSupabaseServerEnv();
    if (!envCheck.ok) {
      console.error("[auth/signup] Supabase server env invalid:", envCheck.code);
      return NextResponse.json(
        {
          error:
            "Authentication service is not configured. Add valid NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to your environment variables.",
          code: envCheck.code,
        },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const confirmPassword =
      typeof body.confirmPassword === "string" ? body.confirmPassword : "";

    if (fullName.length < 2) {
      return NextResponse.json(
        { error: "Full name must be at least 2 characters.", code: "invalid_full_name" },
        { status: 400 }
      );
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address.", code: "invalid_email" },
        { status: 400 }
      );
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return NextResponse.json(
        {
          error:
            "Password must be at least 8 characters and include both letters and numbers.",
          code: "weak_password",
        },
        { status: 400 }
      );
    }
    if (confirmPassword && password !== confirmPassword) {
      return NextResponse.json(
        { error: "Passwords do not match.", code: "password_mismatch" },
        { status: 400 }
      );
    }

    const origin =
      request.headers.get("origin") ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      new URL(request.url).origin;

    const supabase = getAnonServerClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
        emailRedirectTo: `${origin}/login`,
      },
    });

    if (error) {
      const classified = classifyAuthError(error, "Unable to create account.");
      console.error("[auth/signup] Supabase Auth error:", {
        code: classified.code,
        status: classified.status,
      });
      return NextResponse.json(
        { error: classified.message, code: classified.code },
        { status: classified.status }
      );
    }

    // Supabase returns an empty identities array when email already exists and confirmation is enabled
    if (
      data?.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      return NextResponse.json(
        {
          error:
            "An account with this email is already registered. Please sign in or use Forgot Password.",
          code: "email_already_registered",
        },
        { status: 409 }
      );
    }

    const createdUser = data?.user ?? null;
    const createdSession = data?.session ?? null;

    if (!createdUser) {
      return NextResponse.json(
        {
          error: "Account creation did not return a user record. Please try again.",
          code: "auth_error",
        },
        { status: 500 }
      );
    }

    // Safely ensure profile record exists without risking duplicate user accounts on retry
    if (createdSession?.access_token) {
      try {
        const userDb = getUserScopedClient(createdSession.access_token);
        const { data: existingProfile } = await userDb
          .from("profiles")
          .select("id")
          .eq("id", createdUser.id)
          .maybeSingle();

        if (!existingProfile) {
          const { error: insertProfileErr } = await userDb.from("profiles").insert([
            {
              id: createdUser.id,
              full_name: fullName,
              email,
              role: "student",
            },
          ]);
          if (insertProfileErr && insertProfileErr.code !== "23505") {
            console.error("[auth/signup] Profile insert warning:", insertProfileErr.code);
          }
        }
      } catch (profileErr) {
        console.error("[auth/signup] Profile sync error:", profileErr);
      }
    } else if (isServiceRoleConfigured()) {
      try {
        const serviceDb = getServiceRoleClient();
        await serviceDb
          .from("profiles")
          .upsert(
            {
              id: createdUser.id,
              full_name: fullName,
              email,
              role: "student",
            },
            { onConflict: "id", ignoreDuplicates: true }
          );
      } catch (profileErr) {
        console.error("[auth/signup] Service profile sync warning:", profileErr);
      }
    }

    const requiresEmailVerification = !createdSession;

    return NextResponse.json(
      {
        success: true,
        requiresEmailVerification,
        message: requiresEmailVerification
          ? `Account created for ${email}. Please check your email inbox to confirm your account before signing in.`
          : "Account created successfully.",
        user: {
          id: createdUser.id,
          email: createdUser.email,
        },
        session: createdSession
          ? {
              access_token: createdSession.access_token,
              refresh_token: createdSession.refresh_token,
            }
          : null,
      },
      { status: 201 }
    );
  } catch (err) {
    const classified = classifyAuthError(err, "Unexpected error during registration.");
    console.error("[auth/signup] Unexpected failure:", {
      code: classified.code,
      status: classified.status,
    });
    return NextResponse.json(
      { error: classified.message, code: classified.code },
      { status: classified.status >= 400 ? classified.status : 500 }
    );
  }
}
