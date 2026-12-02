import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, profile, user } = authResult.auth;

    let query = db
      .from("classes")
      .select("*, departments(id, name, code), profiles!classes_teacher_id_fkey(id, full_name, email)")
      .order("name", { ascending: true });

    if (profile.role === "teacher") {
      query = query.eq("teacher_id", user.id);
    }

    const { data, error } = await query;
    if (error) {
      // Fallback if profile foreign key join alias is unavailable
      let fallback = db
        .from("classes")
        .select("*, departments(id, name, code)")
        .order("name", { ascending: true });
      if (profile.role === "teacher") {
        fallback = fallback.eq("teacher_id", user.id);
      }
      const fbRes = await fallback;
      if (fbRes.error) throw fbRes.error;
      return NextResponse.json({ success: true, data: fbRes.data || [] });
    }

    return NextResponse.json({ success: true, data: data || [] });
  } catch (error: any) {
    console.error("Error fetching classes:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load classes" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, user } = authResult.auth;

    const body = await request.json();
    const name = String(body.name || "").trim();
    const section = String(body.section || "A").trim().toUpperCase();
    const year = Number(body.year ?? 1);
    const semester = Number(body.semester ?? 1);

    if (!name) {
      return NextResponse.json(
        { error: "Class name is required" },
        { status: 400 }
      );
    }

    const { data, error } = await db
      .from("classes")
      .insert([
        {
          name,
          section,
          year,
          semester,
          department_id: body.departmentId || null,
          teacher_id: body.teacherId || user.id,
        },
      ])
      .select("*, departments(id, name, code)")
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error: any) {
    console.error("Error creating class:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to create class" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const body = await request.json();
    const id = String(body.id || "").trim();
    const teacherId = body.teacherId ? String(body.teacherId).trim() : null;

    if (!id) {
      return NextResponse.json({ error: "Class id is required" }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (body.teacherId !== undefined) updates.teacher_id = teacherId;
    if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim();

    const { data, error } = await db
      .from("classes")
      .update(updates)
      .eq("id", id)
      .select("*, departments(id, name, code)")
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("Error updating class:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update class" },
      { status: 500 }
    );
  }
}
