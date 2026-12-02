import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const { data, error } = await db
      .from("classes")
      .select("*, departments(id, name, code)")
      .order("name", { ascending: true });

    if (error) throw error;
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
