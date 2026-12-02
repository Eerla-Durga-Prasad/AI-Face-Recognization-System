import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const { data, error } = await db
      .from("profiles")
      .select("id, full_name, email, role, phone, created_at")
      .order("created_at", { ascending: false });

    if (error) throw error;
    return NextResponse.json({ success: true, data: data || [] });
  } catch (error: any) {
    console.error("Error fetching users:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load user accounts" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, user } = authResult.auth;

    const body = await request.json();
    const userId = String(body.userId || "").trim();
    const role = String(body.role || "").trim();

    if (!userId || !["admin", "teacher", "student"].includes(role)) {
      return NextResponse.json(
        { error: "Valid userId and role (admin, teacher, student) required" },
        { status: 400 }
      );
    }

    if (userId === user.id && role !== "admin") {
      return NextResponse.json(
        { error: "You cannot demote your own administrator account" },
        { status: 400 }
      );
    }

    const { data, error } = await db
      .from("profiles")
      .update({ role })
      .eq("id", userId)
      .select("id, full_name, email, role")
      .single();

    if (error) throw error;
    return NextResponse.json({
      success: true,
      message: `Role updated to ${role}`,
      data,
    });
  } catch (error: any) {
    console.error("Error updating user role:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update role" },
      { status: 500 }
    );
  }
}
