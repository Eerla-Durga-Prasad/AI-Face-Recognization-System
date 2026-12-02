import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { getTeacherAssignedClassIds, isSchemaMissingError } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, profile, user } = authResult.auth;

    let query = db
      .from("attendance_sessions")
      .select(
        "*, subjects(id, name, code), classes(id, name, section, teacher_id), departments(id, name, code)"
      )
      .order("session_date", { ascending: false })
      .order("start_time", { ascending: false })
      .limit(50);

    if (profile.role === "teacher") {
      const assignedClassIds = await getTeacherAssignedClassIds(db, user.id);
      if (assignedClassIds.length > 0) {
        query = query.or(
          `teacher_id.eq.${user.id},class_id.in.(${assignedClassIds.join(",")})`
        );
      } else {
        query = query.eq("teacher_id", user.id);
      }
    }

    const { data, error } = await query;

    if (error) {
      if (isSchemaMissingError(error)) {
        return NextResponse.json({
          success: true,
          sessionsSupported: false,
          data: [],
        });
      }
      throw error;
    }

    return NextResponse.json({
      success: true,
      sessionsSupported: true,
      data: data || [],
    });
  } catch (error: any) {
    console.error("Error fetching sessions:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load sessions" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, profile, user } = authResult.auth;

    const body = await request.json();
    const title = String(body.title || "").trim();
    const classId = body.classId ? String(body.classId).trim() : null;

    if (!title) {
      return NextResponse.json(
        { error: "Session title is required" },
        { status: 400 }
      );
    }

    if (profile.role === "teacher") {
      const assignedClassIds = await getTeacherAssignedClassIds(db, user.id);
      if (classId && !assignedClassIds.includes(classId)) {
        return NextResponse.json(
          { error: "Forbidden: you can only start sessions for your assigned classes" },
          { status: 403 }
        );
      }
      if (!classId && assignedClassIds.length === 0) {
        return NextResponse.json(
          {
            error:
              "No class is assigned to your teacher account yet. Ask an Administrator to assign a class first.",
          },
          { status: 422 }
        );
      }
    }

    const now = new Date();
    const { data, error } = await db
      .from("attendance_sessions")
      .insert([
        {
          title,
          subject_id: body.subjectId || null,
          class_id: classId,
          department_id: body.departmentId || null,
          teacher_id: user.id,
          session_date: body.sessionDate || now.toISOString().split("T")[0],
          start_time: body.startTime || now.toTimeString().split(" ")[0],
          end_time: body.endTime || null,
          status: body.status || "active",
        },
      ])
      .select(
        "*, subjects(id, name, code), classes(id, name, section), departments(id, name, code)"
      )
      .single();

    if (error) {
      if (isSchemaMissingError(error)) {
        return NextResponse.json(
          {
            error:
              "attendance_sessions table is not created yet. Run supabase/migrations/001_enhancements.sql in Supabase SQL Editor.",
            migrationRequired: true,
          },
          { status: 422 }
        );
      }
      throw error;
    }

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error: any) {
    console.error("Error creating session:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to create session" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, profile, user } = authResult.auth;

    const body = await request.json();
    const id = String(body.id || "").trim();
    const status = String(body.status || "").trim();

    if (!id || !["scheduled", "active", "completed", "cancelled"].includes(status)) {
      return NextResponse.json(
        { error: "Valid session id and status are required" },
        { status: 400 }
      );
    }

    if (profile.role === "teacher") {
      const { data: existing } = await db
        .from("attendance_sessions")
        .select("id, teacher_id, class_id")
        .eq("id", id)
        .maybeSingle();
      if (!existing) {
        return NextResponse.json({ error: "Session not found" }, { status: 404 });
      }
      const assigned = await getTeacherAssignedClassIds(db, user.id);
      const isOwner =
        existing.teacher_id === user.id ||
        (existing.class_id && assigned.includes(existing.class_id));
      if (!isOwner) {
        return NextResponse.json(
          { error: "Forbidden: session belongs to another teacher" },
          { status: 403 }
        );
      }
    }

    const updates: Record<string, unknown> = { status };
    if (status === "completed") {
      updates.end_time = new Date().toTimeString().split(" ")[0];
    }

    const { data, error } = await db
      .from("attendance_sessions")
      .update(updates)
      .eq("id", id)
      .select("*, subjects(id, name, code), classes(id, name, section), departments(id, name, code)")
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("Error updating session:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update session" },
      { status: 500 }
    );
  }
}
