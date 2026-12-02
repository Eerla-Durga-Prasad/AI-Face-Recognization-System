import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authResult = await requireAuth(request);
  if ("errorResponse" in authResult) return authResult.errorResponse;
  const { profile, db, user } = authResult.auth;

  let studentInfo = null;
  if (profile.role === "student") {
    const { data } = await db
      .from("students")
      .select("*, departments(name, code), classes(name, section)")
      .eq("user_id", user.id)
      .maybeSingle();
    studentInfo = data;
  }

  return NextResponse.json({
    success: true,
    data: {
      profile,
      student: studentInfo,
    },
  });
}

export async function PATCH(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { user, db } = authResult.auth;

    const body = await request.json();
    const updates: Record<string, unknown> = {};

    if (typeof body.fullName === "string") {
      const trimmed = body.fullName.trim();
      if (trimmed.length < 2) {
        return NextResponse.json(
          { error: "Full name must be at least 2 characters" },
          { status: 400 }
        );
      }
      updates.full_name = trimmed;
    }

    if (typeof body.phone === "string") {
      updates.phone = body.phone.trim() || null;
    }

    if (typeof body.avatarUrl === "string" || body.avatarUrl === null) {
      if (typeof body.avatarUrl === "string" && body.avatarUrl.length > 600_000) {
        return NextResponse.json(
          { error: "Profile photo is too large (max ~400KB)" },
          { status: 400 }
        );
      }
      updates.avatar_url = body.avatarUrl;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No valid fields to update" },
        { status: 400 }
      );
    }

    const { data, error } = await db
      .from("profiles")
      .update(updates)
      .eq("id", user.id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error("Profile update error:", error);
    return NextResponse.json(
      { error: "Failed to update profile" },
      { status: 500 }
    );
  }
}
