import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { decodeDescriptorFromBytea } from "@/lib/biometrics";
import {
  getTeacherAssignedClassIds,
  isSchemaMissingError,
  normalizeStudentRecord,
  resolveStudentForAuthUser,
} from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

/**
 * Returns consented enrolled face descriptors ONLY for authenticated Admin/Teacher
 * running the face scanner. Never exposed to public or student accounts.
 */
export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, profile, user } = authResult.auth;

    const { searchParams } = new URL(request.url);
    const departmentId = searchParams.get("departmentId");
    const classId = searchParams.get("classId");

    let assignedClassIds: string[] | null = null;
    if (profile.role === "teacher") {
      assignedClassIds = await getTeacherAssignedClassIds(db, user.id);
      if (classId && !assignedClassIds.includes(classId)) {
        return NextResponse.json(
          { error: "Forbidden: class is not assigned to your teacher account" },
          { status: 403 }
        );
      }
      if (!classId && assignedClassIds.length === 0) {
        return NextResponse.json({
          success: true,
          count: 0,
          data: [],
        });
      }
    }

    const baseSelect = `
      id, user_id, roll_number, department_id, class_id, year, semester, section,
      face_registered, face_embedding,
      profiles!students_user_id_fkey(full_name, email, avatar_url),
      departments(id, name, code)
    `;

    const extendedSelect = `
      id, user_id, roll_number, full_name, registration_number, department_id, class_id, year, semester, section,
      face_registered, face_embedding, biometric_consent, enrollment_status,
      profiles!students_user_id_fkey(full_name, email, avatar_url),
      departments(id, name, code)
    `;

    let query = db
      .from("students")
      .select(extendedSelect)
      .eq("face_registered", true)
      .eq("biometric_consent", true);

    if (departmentId) query = query.eq("department_id", departmentId);
    if (classId) {
      query = query.eq("class_id", classId);
    } else if (assignedClassIds) {
      query = query.in("class_id", assignedClassIds);
    }

    let { data: students, error } = await query;

    if (error && isSchemaMissingError(error)) {
      let fallbackQuery = db
        .from("students")
        .select(baseSelect)
        .eq("face_registered", true);
      if (departmentId) fallbackQuery = fallbackQuery.eq("department_id", departmentId);
      if (classId) {
        fallbackQuery = fallbackQuery.eq("class_id", classId);
      } else if (assignedClassIds) {
        fallbackQuery = fallbackQuery.in("class_id", assignedClassIds);
      }
      const fbRes = await fallbackQuery;
      students = fbRes.data as any;
      error = fbRes.error;
    }

    if (error) throw error;

    const enrolledList: Array<{
      studentId: string;
      displayName: string;
      rollNumber: string;
      registrationNumber: string | null;
      departmentId: string | null;
      departmentName: string;
      classId: string | null;
      year: number;
      section: string;
      biometricConsent: boolean;
      descriptor: number[];
    }> = [];

    for (const rawStudent of students || []) {
      if (rawStudent.enrollment_status === "inactive") continue;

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
          registrationNumber: rawStudent.registration_number || null,
          departmentId: rawStudent.department_id,
          departmentName: normalized.departments?.name || "Unassigned",
          classId: rawStudent.class_id,
          year: rawStudent.year,
          section: rawStudent.section,
          biometricConsent: rawStudent.biometric_consent !== false,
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

/**
 * Deletes enrolled face samples and withdraws biometric consent.
 * Students may purge ONLY their own biometric data; teachers are scoped to assigned classes; admins have full access.
 */
export async function DELETE(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher", "student"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, serviceDb, profile, user } = authResult.auth;

    let targetStudentId: string | null = null;
    let writeDb = db;

    if (profile.role === "student") {
      const ownStudent = await resolveStudentForAuthUser(
        db,
        serviceDb,
        user.id,
        user.email
      );
      if (!ownStudent) {
        return NextResponse.json(
          { error: "No linked student record found" },
          { status: 404 }
        );
      }
      targetStudentId = ownStudent.id;
      writeDb = serviceDb || db;
    } else {
      const { searchParams } = new URL(request.url);
      targetStudentId = searchParams.get("studentId");
      if (!targetStudentId) {
        return NextResponse.json(
          { error: "studentId is required" },
          { status: 400 }
        );
      }

      if (profile.role === "teacher") {
        const { data: studentRow } = await db
          .from("students")
          .select("id, class_id")
          .eq("id", targetStudentId)
          .maybeSingle();
        if (!studentRow) {
          return NextResponse.json({ error: "Student not found" }, { status: 404 });
        }
        const assigned = await getTeacherAssignedClassIds(db, user.id);
        if (studentRow.class_id && !assigned.includes(studentRow.class_id)) {
          return NextResponse.json(
            { error: "Forbidden: student is not in your assigned classes" },
            { status: 403 }
          );
        }
      }
    }

    await writeDb.from("face_samples").delete().eq("student_id", targetStudentId);

    const extReset = await writeDb
      .from("students")
      .update({
        face_registered: false,
        face_embedding: null,
        face_embedding_updated_at: null,
        biometric_consent: false,
        biometric_consent_at: null,
      })
      .eq("id", targetStudentId);

    if (extReset.error && isSchemaMissingError(extReset.error)) {
      const baseReset = await writeDb
        .from("students")
        .update({
          face_registered: false,
          face_embedding: null,
          face_embedding_updated_at: null,
        })
        .eq("id", targetStudentId);
      if (baseReset.error) throw baseReset.error;
    } else if (extReset.error) {
      throw extReset.error;
    }

    if (profile.role === "student") {
      await writeDb.from("notifications").insert([
        {
          user_id: user.id,
          title: "Biometric Data Removed",
          message:
            "Your stored facial descriptors have been deleted and consent has been withdrawn.",
          type: "info",
        },
      ]);
    }

    return NextResponse.json({
      success: true,
      message: "Biometric face samples removed and consent withdrawn",
    });
  } catch (error: any) {
    console.error("Error deleting face samples:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to delete face samples" },
      { status: 500 }
    );
  }
}
