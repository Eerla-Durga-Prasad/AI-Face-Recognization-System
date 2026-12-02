import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { isSchemaMissingError } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const { data, error } = await db
      .from("attendance_sessions")
      .select(
        "*, subjects(id, name, code), classes(id, name, section), departments(id, name, code)"
      )
      .order("session_date", { ascending: false })
      .order("start_time", { ascending: false })
      .limit(50);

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
    const { db, user } = authResult.auth;

    const body = await request.json();
    const title = String(body.title || "").trim();
    if (!title) {
      return NextResponse.json(
        { error: "Session title is required" },
        { status: 400 }
      );
    }

    const { data, error } = await db
      .from("attendance_sessions")
      .insert([
        {
          title,
          subject_id: body.subjectId || null,
          class_id: body.classId || null,
          department_id: body.departmentId || null,
          teacher_id: user.id,
          session_date: body.sessionDate || new Date().toISOString().split("T")[0],
          start_time: body.startTime || new Date().toTimeString().split(" ")[0],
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
    const { db } = authResult.auth;

    const body = await request.json();
    if (!body.id || !body.status) {
      return NextResponse.json(
        { error: "id and status are required" },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = { status: body.status };
    if (body.status === "completed") {
      updates.end_time = new Date().toTimeString().split(" ")[0];
    }

    const { data, error } = await db
      .from("attendance_sessions")
      .update(updates)
      .eq("id", body.id)
      .select("*")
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
