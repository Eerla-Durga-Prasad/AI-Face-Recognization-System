import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  decodeDescriptorFromBytea,
  distanceToConfidence,
  euclideanDistance,
  isValidDescriptor,
} from "@/lib/biometrics";
import { loadSystemConfig, normalizeStudentRecord } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, user } = authResult.auth;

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
    const date = body.date || new Date().toISOString().split("T")[0];

    if (!isValidDescriptor(descriptor)) {
      return NextResponse.json(
        { error: "Valid 128-d face descriptor is required" },
        { status: 400 }
      );
    }

    const config = await loadSystemConfig(db);
    const maxDistance =
      typeof body.maxDistance === "number" && body.maxDistance > 0.2 && body.maxDistance < 0.9
        ? body.maxDistance
        : config.recognitionDistanceThreshold;

    const { data: students, error } = await db
      .from("students")
      .select(
        `
        id, user_id, roll_number, department_id, class_id, year, semester, section,
        face_registered, face_embedding,
        profiles!students_user_id_fkey(full_name, email),
        departments(id, name, code)
      `
      )
      .eq("face_registered", true);

    if (error) throw error;

    let bestStudent: any = null;
    let bestDistance = Infinity;

    for (const s of students || []) {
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
          : "No enrolled face descriptors found in database",
      });
    }

    const normalized = normalizeStudentRecord(bestStudent);
    const confidence = distanceToConfidence(bestDistance);

    // Check if already marked in this session/date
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
