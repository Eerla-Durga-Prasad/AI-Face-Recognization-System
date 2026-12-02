import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { decodeDescriptorFromBytea } from "@/lib/biometrics";
import { normalizeStudentRecord } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

/**
 * Returns enrolled face descriptors ONLY for authenticated Admin/Teacher
 * running the face scanner. Never exposed to public or student accounts.
 */
export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const { searchParams } = new URL(request.url);
    const departmentId = searchParams.get("departmentId");
    const classId = searchParams.get("classId");

    let query = db
      .from("students")
      .select(
        `
        id, user_id, roll_number, department_id, class_id, year, semester, section,
        face_registered, face_embedding,
        profiles!students_user_id_fkey(full_name, email, avatar_url),
        departments(id, name, code)
      `
      )
      .eq("face_registered", true);

    if (departmentId) query = query.eq("department_id", departmentId);
    if (classId) query = query.eq("class_id", classId);

    const { data: students, error } = await query;
    if (error) throw error;

    // Fetch latest samples as backup if student.face_embedding is empty
    const enrolledList: Array<{
      studentId: string;
      displayName: string;
      rollNumber: string;
      departmentId: string | null;
      departmentName: string;
      classId: string | null;
      year: number;
      section: string;
      descriptor: number[];
    }> = [];

    for (const rawStudent of students || []) {
      const normalized = normalizeStudentRecord(rawStudent);
      let descriptor = decodeDescriptorFromBytea(rawStudent.face_embedding);

      if (!descriptor) {
        const { data: sample } = await db
          .from("face_samples")
          .select("embedding")
          .eq("student_id", rawStudent.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (sample) {
          descriptor = decodeDescriptorFromBytea(sample.embedding);
        }
      }

      if (descriptor) {
        enrolledList.push({
          studentId: rawStudent.id,
          displayName: normalized.display_name,
          rollNumber: rawStudent.roll_number,
          departmentId: rawStudent.department_id,
          departmentName: normalized.departments?.name || "Unassigned",
          classId: rawStudent.class_id,
          year: rawStudent.year,
          section: rawStudent.section,
          descriptor,
        });
      }
    }

    return NextResponse.json({
      success: true,
      count: enrolledList.length,
      data: enrolledList,
    });
  } catch (error: any) {
    console.error("Error fetching face samples:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load enrolled face templates" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const { searchParams } = new URL(request.url);
    const studentId = searchParams.get("studentId");

    if (!studentId) {
      return NextResponse.json(
        { error: "studentId is required" },
        { status: 400 }
      );
    }

    await db.from("face_samples").delete().eq("student_id", studentId);
    const { error } = await db
      .from("students")
      .update({
        face_registered: false,
        face_embedding: null,
        face_embedding_updated_at: null,
      })
      .eq("id", studentId);

    if (error) throw error;

    return NextResponse.json({
      success: true,
      message: "Biometric face samples removed",
    });
  } catch (error: any) {
    console.error("Error deleting face samples:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to delete face samples" },
      { status: 500 }
    );
  }
}
