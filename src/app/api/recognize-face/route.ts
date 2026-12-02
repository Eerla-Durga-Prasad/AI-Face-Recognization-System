import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  decodeDescriptorFromBytea,
  distanceToConfidence,
  euclideanDistance,
  isValidDescriptor,
} from "@/lib/biometrics";
import {
  getTeacherAssignedClassIds,
  isSchemaMissingError,
  loadSystemConfig,
  normalizeStudentRecord,
} from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, profile, user } = authResult.auth;

    const rate = checkRateLimit(`recognize:${user.id}`, 120, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Recognition rate limit reached. Slow down." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const descriptor = body.descriptor;
    const sessionId = body.sessionId ? String(body.sessionId) : null;
    const subjectId = body.subjectId ? String(body.subjectId) : null;
    const classId = body.classId ? String(body.classId) : null;
    const date = new Date().toISOString().split("T")[0];

    if (!isValidDescriptor(descriptor)) {
      return NextResponse.json(
        { error: "Valid 128-d face descriptor is required" },
        { status: 400 }
      );
    }

    let assignedClassIds: string[] | null = null;
    if (profile.role === "teacher") {
      assignedClassIds = await getTeacherAssignedClassIds(db, user.id);
      if (classId && !assignedClassIds.includes(classId)) {
        return NextResponse.json(
          { error: "Forbidden: selected class is not assigned to you" },
          { status: 403 }
        );
      }
      if (!classId && assignedClassIds.length === 0) {
        return NextResponse.json({
          success: true,
          matched: false,
          student: null,
          distance: null,
          confidence: 0,
          reason: "No classes assigned to your teacher account",
        });
      }
    }

    const config = await loadSystemConfig(db);
    const maxDistance =
      typeof body.maxDistance === "number" && body.maxDistance > 0.2 && body.maxDistance < 0.9
        ? body.maxDistance
        : config.recognitionDistanceThreshold;

    const extendedCols = `
      id, user_id, roll_number, full_name, registration_number, department_id, class_id, year, semester, section,
      face_registered, face_embedding, biometric_consent, enrollment_status,
      profiles!students_user_id_fkey(full_name, email),
      departments(id, name, code)
    `;
    const baseCols = `
      id, user_id, roll_number, department_id, class_id, year, semester, section,
      face_registered, face_embedding,
      profiles!students_user_id_fkey(full_name, email),
      departments(id, name, code)
    `;

    let query = db
      .from("students")
      .select(extendedCols)
      .eq("face_registered", true)
      .eq("biometric_consent", true);

    if (classId) {
      query = query.eq("class_id", classId);
    } else if (assignedClassIds) {
      query = query.in("class_id", assignedClassIds);
    }

    let { data: students, error } = await query;

    if (error && isSchemaMissingError(error)) {
      let fbQuery = db
        .from("students")
        .select(baseCols)
        .eq("face_registered", true);
      if (classId) {
        fbQuery = fbQuery.eq("class_id", classId);
      } else if (assignedClassIds) {
        fbQuery = fbQuery.in("class_id", assignedClassIds);
      }
      const fbRes = await fbQuery;
      students = fbRes.data as any;
      error = fbRes.error;
    }

    if (error) throw error;

    let bestStudent: any = null;
    let bestDistance = Infinity;

    for (const s of students || []) {
      if (s.enrollment_status === "inactive") continue;
      const enrolled = decodeDescriptorFromBytea(s.face_embedding);
      if (!enrolled) continue;
      const dist = euclideanDistance(descriptor, enrolled);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestStudent = s;
      }
    }

    if (!bestStudent || bestDistance >= maxDistance) {
      return NextResponse.json({
        success: true,
        matched: false,
        student: null,
        distance: Number.isFinite(bestDistance) ? Number(bestDistance.toFixed(4)) : null,
        confidence: Number.isFinite(bestDistance)
          ? distanceToConfidence(bestDistance)
          : 0,
        threshold: maxDistance,
        reason: bestStudent
          ? "Face did not meet recognition confidence threshold"
          : "No consented enrolled face descriptors found in class",
      });
    }

    const normalized = normalizeStudentRecord(bestStudent);
    const confidence = distanceToConfidence(bestDistance);

    let alreadyMarked = false;
    if (sessionId) {
      const { data: existing } = await db
        .from("attendance")
        .select("id")
        .eq("student_id", bestStudent.id)
        .eq("session_id", sessionId)
        .maybeSingle();
      alreadyMarked = Boolean(existing);
    } else if (subjectId) {
      const { data: existing } = await db
        .from("attendance")
        .select("id")
        .eq("student_id", bestStudent.id)
        .eq("subject_id", subjectId)
        .eq("date", date)
        .maybeSingle();
      alreadyMarked = Boolean(existing);
    } else {
      const { data: existing } = await db
        .from("attendance")
        .select("id")
        .eq("student_id", bestStudent.id)
        .eq("date", date)
        .maybeSingle();
      alreadyMarked = Boolean(existing);
    }

    return NextResponse.json({
      success: true,
      matched: true,
      alreadyMarked,
      distance: Number(bestDistance.toFixed(4)),
      confidence,
      threshold: maxDistance,
      student: {
        id: bestStudent.id,
        displayName: normalized.display_name,
        rollNumber: bestStudent.roll_number,
        registrationNumber: bestStudent.registration_number || null,
        departmentId: bestStudent.department_id,
        departmentName: normalized.departments?.name || "Unassigned",
        classId: bestStudent.class_id,
        year: bestStudent.year,
        section: bestStudent.section,
      },
    });
  } catch (error: any) {
    console.error("Error recognizing face:", error);
    return NextResponse.json(
      { error: error?.message || "Face recognition failed" },
      { status: 500 }
    );
  }
}
