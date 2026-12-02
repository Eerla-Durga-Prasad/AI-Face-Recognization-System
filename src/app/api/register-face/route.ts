import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  averageDescriptors,
  encodeDescriptorToByteaHex,
  isValidDescriptor,
} from "@/lib/biometrics";
import {
  getTeacherAssignedClassIds,
  isSchemaMissingError,
  normalizeStudentRecord,
  resolveStudentForAuthUser,
} from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

/**
 * Returns ONLY non-raw biometric enrollment status metadata for the authenticated student
 * (or for a specific student when requested by an authorized teacher/admin).
 * Never exposes raw 128-d face embeddings to browser clients here.
 */
export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher", "student"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, serviceDb, profile, user } = authResult.auth;
    const reader = serviceDb || db;

    let studentRow: any = null;
    if (profile.role === "student") {
      studentRow = await resolveStudentForAuthUser(db, serviceDb, user.id, user.email);
    } else {
      const requestedId = new URL(request.url).searchParams.get("studentId");
      if (!requestedId) {
        return NextResponse.json(
          { error: "studentId query parameter is required" },
          { status: 400 }
        );
      }
      const { data, error } = await db
        .from("students")
        .select("*, departments(id, name, code), classes(id, name, section, teacher_id)")
        .eq("id", requestedId)
        .maybeSingle();
      if (error) throw error;
      studentRow = data;

      if (studentRow && profile.role === "teacher") {
        const assigned = await getTeacherAssignedClassIds(db, user.id);
        if (studentRow.class_id && !assigned.includes(studentRow.class_id)) {
          return NextResponse.json(
            { error: "Forbidden: student does not belong to your assigned classes" },
            { status: 403 }
          );
        }
      }
    }

    if (!studentRow) {
      return NextResponse.json({
        success: true,
        linked: false,
        student: null,
      });
    }

    const { count: sampleCount } = await reader
      .from("face_samples")
      .select("id", { count: "exact", head: true })
      .eq("student_id", studentRow.id);

    const normalized = normalizeStudentRecord({
      ...studentRow,
      profiles: profile.role === "student" ? profile : studentRow.profiles,
    });

    return NextResponse.json({
      success: true,
      linked: true,
      student: {
        id: studentRow.id,
        displayName: normalized.display_name,
        rollNumber: studentRow.roll_number,
        registrationNumber: studentRow.registration_number || null,
        departmentName: studentRow.departments?.name || "Unassigned",
        className: studentRow.classes
          ? `${studentRow.classes.name} (Sec ${studentRow.classes.section})`
          : "Unassigned",
        faceRegistered: Boolean(studentRow.face_registered),
        biometricConsent: Boolean(studentRow.biometric_consent),
        biometricConsentAt: studentRow.biometric_consent_at || null,
        faceUpdatedAt: studentRow.face_embedding_updated_at || null,
        enrollmentStatus: studentRow.enrollment_status || "active",
        sampleCount: sampleCount ?? 0,
      },
    });
  } catch (error: any) {
    console.error("Error fetching biometric enrollment status:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load biometric enrollment status" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher", "student"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, serviceDb, profile, user } = authResult.auth;

    const rate = checkRateLimit(`register-face:${user.id}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many face enrollment requests. Please wait." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const biometricConsent = body.biometricConsent === true;
    const photoUrl = typeof body.photoUrl === "string" ? body.photoUrl : null;
    const deviceInfo = String(body.deviceInfo || "web-camera").slice(0, 120);
    const qualityScores: number[] = Array.isArray(body.qualityScores)
      ? body.qualityScores
      : [];

    const rawDescriptors: unknown[] = Array.isArray(body.descriptors)
      ? body.descriptors
      : body.descriptor
      ? [body.descriptor]
      : [];

    if (!biometricConsent) {
      return NextResponse.json(
        {
          error:
            "Explicit biometric consent confirmation is required before capturing or saving face data.",
        },
        { status: 400 }
      );
    }

    const validDescriptors = rawDescriptors.filter((d): d is number[] =>
      isValidDescriptor(d)
    );
    if (validDescriptors.length === 0) {
      return NextResponse.json(
        {
          error:
            "At least one valid 128-d face descriptor is required. Ensure a single face is clearly visible.",
        },
        { status: 400 }
      );
    }

    let targetStudent: any = null;
    let writeDb = db;

    if (profile.role === "student") {
      // Strictly associate enrollment with the authenticated student's own linked record
      targetStudent = await resolveStudentForAuthUser(
        db,
        serviceDb,
        user.id,
        user.email
      );
      if (!targetStudent) {
        return NextResponse.json(
          {
            error:
              "Your account is not linked to a student roll record yet. Ask your teacher or administrator to link your email to your student profile.",
          },
          { status: 422 }
        );
      }
      // Verified user ownership: use serviceDb if available so Migration 002 RLS allows authorized self-enrollment
      writeDb = serviceDb || db;
    } else {
      const studentId = String(body.studentId || "").trim();
      if (!studentId) {
        return NextResponse.json(
          { error: "studentId is required" },
          { status: 400 }
        );
      }

      const { data: student, error: studentErr } = await db
        .from("students")
        .select("id, user_id, class_id")
        .eq("id", studentId)
        .maybeSingle();

      if (studentErr || !student) {
        return NextResponse.json({ error: "Student not found" }, { status: 404 });
      }

      if (profile.role === "teacher") {
        const assigned = await getTeacherAssignedClassIds(db, user.id);
        if (student.class_id && !assigned.includes(student.class_id)) {
          return NextResponse.json(
            { error: "Forbidden: student is not in your assigned classes" },
            { status: 403 }
          );
        }
      }

      targetStudent = student;
    }

    const averaged = averageDescriptors(validDescriptors);
    const avgHex = encodeDescriptorToByteaHex(averaged);
    const nowIso = new Date().toISOString();

    if (body.replaceExisting !== false) {
      await writeDb.from("face_samples").delete().eq("student_id", targetStudent.id);
    }

    const sampleRows = validDescriptors.map((desc, idx) => ({
      student_id: targetStudent.id,
      embedding: encodeDescriptorToByteaHex(desc),
      quality_score: Number(qualityScores[idx] ?? 0.9),
      is_blurry: false,
      is_multi_face: false,
      is_no_face: false,
      device_info: deviceInfo,
    }));

    const { error: sampleInsertErr } = await writeDb
      .from("face_samples")
      .insert(sampleRows);
    if (sampleInsertErr) throw sampleInsertErr;

    const extUpdates: Record<string, unknown> = {
      face_registered: true,
      face_embedding: avgHex,
      face_embedding_updated_at: nowIso,
      biometric_consent: true,
      biometric_consent_at: nowIso,
    };
    if (photoUrl && photoUrl.length <= 600_000) {
      extUpdates.photo_url = photoUrl;
    }

    const { error: updateErr } = await writeDb
      .from("students")
      .update(extUpdates)
      .eq("id", targetStudent.id);

    if (updateErr && isSchemaMissingError(updateErr)) {
      const { error: fallbackErr } = await writeDb
        .from("students")
        .update({
          face_registered: true,
          face_embedding: avgHex,
          face_embedding_updated_at: nowIso,
        })
        .eq("id", targetStudent.id);
      if (fallbackErr) throw fallbackErr;
    } else if (updateErr) {
      throw updateErr;
    }

    if (targetStudent.user_id) {
      await writeDb.from("notifications").insert([
        {
          user_id: targetStudent.user_id,
          title: "Biometric Face Enrolled",
          message: `${validDescriptors.length} consented face sample(s) saved for attendance recognition.`,
          type: "success",
        },
      ]);
    }

    return NextResponse.json({
      success: true,
      message: `Enrolled ${validDescriptors.length} face sample(s) successfully`,
      samplesSaved: validDescriptors.length,
    });
  } catch (error: any) {
    console.error("Error registering face:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to register face samples" },
      { status: 500 }
    );
  }
}
