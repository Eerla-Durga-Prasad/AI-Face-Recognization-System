import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  getAnonServerClient,
  getServiceRoleClient,
  getUserScopedClient,
  isServiceRoleConfigured,
} from "@/lib/supabase-server";
import type { Profile, UserRole } from "@/types";

export interface AuthContextResult {
  user: User;
  profile: Profile;
  accessToken: string;
  db: SupabaseClient;
  serviceDb: SupabaseClient | null;
}

/**
 * Extracts Supabase access token from Authorization header or cookies.
 */
export function extractAccessToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookieToken = request.cookies.get("sb-access-token")?.value;
  if (cookieToken) return cookieToken;

  // Check standard Supabase auth cookie pattern if present
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.endsWith("-auth-token")) {
      try {
        const parsed = JSON.parse(cookie.value);
        if (Array.isArray(parsed) && typeof parsed[0] === "string") {
          return parsed[0];
        }
        if (parsed && typeof parsed.access_token === "string") {
          return parsed.access_token;
        }
      } catch {
        // Ignore malformed cookie
      }
    }
  }

  return null;
}

/**
 * Authenticates the incoming API request, loads the user's profile,
 * and enforces optional role-based authorization on the server.
 */
export async function requireAuth(
  request: NextRequest,
  allowedRoles?: UserRole[]
): Promise<{ auth: AuthContextResult } | { errorResponse: NextResponse }> {
  const accessToken = extractAccessToken(request);

  if (!accessToken) {
    return {
      errorResponse: NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      ),
    };
  }

  const anonClient = getAnonServerClient();
  const {
    data: { user },
    error: userError,
  } = await anonClient.auth.getUser(accessToken);

  if (userError || !user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Invalid or expired session" },
        { status: 401 }
      ),
    };
  }

  const db = getUserScopedClient(accessToken);
  const serviceDb = isServiceRoleConfigured() ? getServiceRoleClient() : null;

  const { data: profileData, error: profileError } = await db
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  let profile: Profile | null = profileData as Profile | null;

  if (profileError || !profile) {
    // Fallback: build minimal safe student profile if profile trigger lagged, never elevate role
    profile = {
      id: user.id,
      full_name:
        (user.user_metadata?.full_name as string) ||
        user.email?.split("@")[0] ||
        "User",
      email: user.email || "",
      role: "student",
      avatar_url: null,
      phone: null,
      created_at: user.created_at,
      updated_at: user.created_at,
    };
  }

  if (allowedRoles && !allowedRoles.includes(profile.role)) {
    return {
      errorResponse: NextResponse.json(
        { error: "Forbidden: insufficient permissions for this action" },
        { status: 403 }
      ),
    };
  }

  return {
    auth: {
      user,
      profile,
      accessToken,
      db,
      serviceDb,
    },
  };
}
