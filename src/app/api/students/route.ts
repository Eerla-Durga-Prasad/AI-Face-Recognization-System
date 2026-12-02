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
} from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

function stripBiometrics(student: any) {
  if (!student) return student;
  const { face_embedding: _hidden, ...rest } = student;
  return normalizeStudentRecord(rest);
}

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { profile, db, user } = authResult.auth;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (id) {
      let query = db
        .from("students")
        .select(
          `
          *,
          profiles!students_user_id_fkey(id, full_name, email, phone, role, avatar_url),
          departments(*),
          classes(*)
        `
        )
        .eq("id", id);

      if (profile.role === "student") {
        query = query.eq("user_id", user.id);
      }

      const { data, error } = await query.maybeSingle();
      if (error) throw error;
      if (!data) {
        return NextResponse.json({ error: "Student not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: stripBiometrics(data) });
    }

    let query = db
      .from("students")
      .select(
        `
        *,
        profiles!students_user_id_fkey(id, full_name, email, phone, role, avatar_url),
        departments(*),
        classes(*)
      `
      )
      .order("created_at", { ascending: false });

    if (profile.role === "student") {
      query = query.eq("user_id", user.id);
    } else if (profile.role === "teacher") {
      const assigned = await getTeacherAssignedClassIds(db, user.id);
      if (assigned.length === 0) {
        return NextResponse.json({ success: true, data: [] });
      }
      query = query.in("class_id", assigned);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({
      success: true,
      data: (data || []).map(stripBiometrics),
    });
  } catch (error: any) {
    console.error("Error fetching students:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch students" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, serviceDb, profile, user } = authResult.auth;

    const rate = checkRateLimit(`students-post:${user.id}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Please slow down." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const fullName = String(body.fullName || body.full_name || "").trim();
    const rollNumber = String(body.rollNumber || body.roll_number || "").trim();
    const registrationNumber = String(
      body.registrationNumber || body.registration_number || ""
    ).trim();
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim();
    const branch = String(body.branch || "").trim();
    const section = String(body.section || "A").trim().toUpperCase();
    const year = Number(body.year ?? 1);
    const semester = Number(body.semester ?? 1);
    const photoUrl = typeof body.photoUrl === "string" ? body.photoUrl : null;
    const biometricConsent = Boolean(body.biometricConsent);
    const rawDescriptors: unknown[] = Array.isArray(body.faceDescriptors)
      ? body.faceDescriptors
      : body.faceDescriptor
      ? [body.faceDescriptor]
      : [];

    if (!fullName || !rollNumber) {
      return NextResponse.json(
        { error: "Student Full Name and Roll Number are required" },
        { status: 400 }
      );
    }
    if (!Number.isInteger(year) || year < 1 || year > 4) {
      return NextResponse.json(
        { error: "Academic Year must be between 1 and 4" },
        { status: 400 }
      );
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
      return NextResponse.json(
        { error: "Semester must be between 1 and 8" },
        { status: 400 }
      );
    }
    if (photoUrl && photoUrl.length > 600_000) {
      return NextResponse.json(
        { error: "Student photo is too large (max ~400KB)" },
        { status: 400 }
      );
    }

    const validDescriptors = rawDescriptors.filter((d): d is number[] =>
      isValidDescriptor(d)
    );
    if (rawDescriptors.length > 0 && validDescriptors.length === 0) {
      return NextResponse.json(
        { error: "Captured face samples are invalid. Please capture a clear face image." },
        { status: 400 }
      );
    }
    if (validDescriptors.length > 0 && !biometricConsent) {
      return NextResponse.json(
        { error: "Biometric enrollment consent must be confirmed before saving face data." },
        { status: 400 }
      );
    }

    // Resolve department_id from id or code
    let departmentId: string | null = body.departmentId || body.department_id || null;
    const deptCodeOrName = String(body.department || "").trim();
    if (!departmentId && deptCodeOrName) {
      const { data: deptRow } = await db
        .from("departments")
        .select("id")
        .or(`code.eq.${deptCodeOrName},name.eq.${deptCodeOrName}`)
        .maybeSingle();
      departmentId = deptRow?.id ?? null;
    }

    // Duplicate roll number check
    const { data: existingRoll } = await db
      .from("students")
      .select("id")
      .ilike("roll_number", rollNumber)
      .maybeSingle();
    if (existingRoll) {
      return NextResponse.json(
        { error: `A student with Roll Number "${rollNumber}" already exists.` },
        { status: 409 }
      );
    }

    // Duplicate registration number check (if column exists)
    if (registrationNumber) {
      const { data: existingReg, error: regErr } = await db
        .from("students")
        .select("id")
        .ilike("registration_number", registrationNumber)
        .maybeSingle();
      if (!regErr && existingReg) {
        return NextResponse.json(
          {
            error: `A student with Registration Number "${registrationNumber}" already exists.`,
          },
          { status: 409 }
        );
      }
    }

    // Link existing profile by email if available
    let linkedUserId: string | null = body.userId || body.user_id || null;
    if (!linkedUserId && email) {
      const lookupClient = serviceDb || db;
      const { data: existingProfile } = await lookupClient
        .from("profiles")
        .select("id")
        .ilike("email", email)
        .maybeSingle();
      if (existingProfile) {
        const { data: alreadyLinked } = await db
          .from("students")
          .select("id")
          .eq("user_id", existingProfile.id)
          .maybeSingle();
        if (!alreadyLinked) {
          linkedUserId = existingProfile.id;
        }
      } else if (serviceDb && body.createAuthAccount) {
        const tempPassword =
          body.tempPassword ||
          `Ft!${Math.random().toString(36).slice(-8)}A9`;
        const { data: createdUser } = await serviceDb.auth.admin.createUser({
          email,
          password: tempPassword,
          email_confirm: true,
          user_metadata: { full_name: fullName },
        });
        if (createdUser?.user?.id) {
          linkedUserId = createdUser.user.id;
        }
      }
    }

    let faceEmbeddingHex: string | null = null;
    if (validDescriptors.length > 0) {
      const avg = averageDescriptors(validDescriptors);
      faceEmbeddingHex = encodeDescriptorToByteaHex(avg);
    }

    let resolvedClassId: string | null = body.classId || body.class_id || null;
    if (profile.role === "teacher") {
      const assigned = await getTeacherAssignedClassIds(db, user.id);
      if (resolvedClassId && !assigned.includes(resolvedClassId)) {
        return NextResponse.json(
          { error: "Forbidden: you can only register students into your assigned classes" },
          { status: 403 }
        );
      }
      if (!resolvedClassId && assigned.length > 0) {
        resolvedClassId = assigned[0];
      }
    }

    const basePayload: Record<string, unknown> = {
      user_id: linkedUserId,
      roll_number: rollNumber,
      department_id: departmentId,
      class_id: resolvedClassId,
      year,
      semester,
      section,
      face_registered: validDescriptors.length > 0,
      face_embedding: faceEmbeddingHex,
      face_embedding_updated_at:
        validDescriptors.length > 0 ? new Date().toISOString() : null,
    };

    const extendedPayload: Record<string, unknown> = {
      ...basePayload,
      full_name: fullName,
      registration_number: registrationNumber || null,
      email: email || null,
      phone: phone || null,
      branch: branch || null,
      photo_url: photoUrl,
      biometric_consent: biometricConsent,
      biometric_consent_at: biometricConsent ? new Date().toISOString() : null,
      enrollment_status: "active",
    };

    let createdStudent: any = null;
    const extInsert = await db
      .from("students")
      .insert([extendedPayload])
      .select(
        `
        *,
        profiles!students_user_id_fkey(id, full_name, email, phone, avatar_url),
        departments(*),
        classes(*)
      `
      )
      .single();

    if (!extInsert.error) {
      createdStudent = extInsert.data;
    } else if (isSchemaMissingError(extInsert.error)) {
      if (!linkedUserId) {
        return NextResponse.json(
          {
            error:
              "Database migration required: run supabase/migrations/001_enhancements.sql in Supabase SQL Editor to store standalone student details (name, email, registration number), or link an existing registered student email.",
            migrationRequired: true,
          },
          { status: 422 }
        );
      }

      const baseInsert = await db
        .from("students")
        .insert([basePayload])
        .select(
          `
          *,
          profiles!students_user_id_fkey(id, full_name, email, phone, avatar_url),
          departments(*),
          classes(*)
        `
        )
        .single();

      if (baseInsert.error) {
        if (baseInsert.error.code === "23505") {
          return NextResponse.json(
            { error: "Duplicate roll number or linked user already exists." },
            { status: 409 }
          );
        }
        throw baseInsert.error;
      }
      createdStudent = baseInsert.data;
    } else {
      if (extInsert.error.code === "23505") {
        return NextResponse.json(
          { error: "Duplicate roll number, registration number, or user account." },
          { status: 409 }
        );
      }
      throw extInsert.error;
    }

    // Store individual face samples if provided
    if (createdStudent && validDescriptors.length > 0) {
      const sampleRows = validDescriptors.map((desc, idx) => ({
        student_id: createdStudent.id,
        embedding: encodeDescriptorToByteaHex(desc),
        quality_score: Number(body.qualityScores?.[idx] ?? 0.9),
        is_blurry: false,
        is_multi_face: false,
        is_no_face: false,
        device_info: String(body.deviceInfo || "web-camera"),
      }));

      const { error: sampleErr } = await db.from("face_samples").insert(sampleRows);
      if (sampleErr) {
        console.warn("Face sample insert warning:", sampleErr.message);
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: "Student registered successfully",
        data: stripBiometrics(createdStudent),
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("Error creating student:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to register student" },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const body = await request.json();
    const id = body.id;
    if (!id) {
      return NextResponse.json(
        { error: "Student ID is required" },
        { status: 400 }
      );
    }

    const rollNumber = body.rollNumber ?? body.roll_number;
    if (rollNumber) {
      const { data: dupRoll } = await db
        .from("students")
        .select("id")
        .ilike("roll_number", String(rollNumber).trim())
        .neq("id", id)
        .maybeSingle();
      if (dupRoll) {
        return NextResponse.json(
          { error: `Roll Number "${rollNumber}" is already assigned to another student.` },
          { status: 409 }
        );
      }
    }

    const baseUpdates: Record<string, unknown> = {};
    if (rollNumber !== undefined) baseUpdates.roll_number = String(rollNumber).trim();
    if (body.departmentId !== undefined || body.department_id !== undefined) {
      baseUpdates.department_id = body.departmentId ?? body.department_id ?? null;
    }
    if (body.classId !== undefined || body.class_id !== undefined) {
      baseUpdates.class_id = body.classId ?? body.class_id ?? null;
    }
    if (body.year !== undefined) baseUpdates.year = Number(body.year);
    if (body.semester !== undefined) baseUpdates.semester = Number(body.semester);
    if (body.section !== undefined) baseUpdates.section = String(body.section).trim().toUpperCase();

    const extendedUpdates: Record<string, unknown> = { ...baseUpdates };
    if (body.fullName !== undefined || body.full_name !== undefined) {
      extendedUpdates.full_name = String(body.fullName ?? body.full_name).trim();
    }
    if (body.registrationNumber !== undefined || body.registration_number !== undefined) {
      extendedUpdates.registration_number =
        String(body.registrationNumber ?? body.registration_number).trim() || null;
    }
    if (body.email !== undefined) {
      extendedUpdates.email = String(body.email).trim().toLowerCase() || null;
    }
    if (body.phone !== undefined) {
      extendedUpdates.phone = String(body.phone).trim() || null;
    }
    if (body.branch !== undefined) {
      extendedUpdates.branch = String(body.branch).trim() || null;
    }
    if (body.photoUrl !== undefined || body.photo_url !== undefined) {
      extendedUpdates.photo_url = body.photoUrl ?? body.photo_url ?? null;
    }
    if (body.enrollmentStatus !== undefined || body.enrollment_status !== undefined) {
      extendedUpdates.enrollment_status =
        body.enrollmentStatus ?? body.enrollment_status;
    }

    let updated: any = null;
    const extRes = await db
      .from("students")
      .update(extendedUpdates)
      .eq("id", id)
      .select(
        `
        *,
        profiles!students_user_id_fkey(id, full_name, email, phone, avatar_url),
        departments(*),
        classes(*)
      `
      )
      .single();

    if (!extRes.error) {
      updated = extRes.data;
    } else if (isSchemaMissingError(extRes.error)) {
      if (Object.keys(baseUpdates).length === 0) {
        return NextResponse.json(
          {
            error:
              "Run supabase/migrations/001_enhancements.sql to update standalone student profile fields.",
          },
          { status: 422 }
        );
      }
      const baseRes = await db
        .from("students")
        .update(baseUpdates)
        .eq("id", id)
        .select(
          `
          *,
          profiles!students_user_id_fkey(id, full_name, email, phone, avatar_url),
          departments(*),
          classes(*)
        `
        )
        .single();
      if (baseRes.error) throw baseRes.error;
      updated = baseRes.data;
    } else {
      if (extRes.error.code === "23505") {
        return NextResponse.json(
          { error: "Duplicate roll number or registration number." },
          { status: 409 }
        );
      }
      throw extRes.error;
    }

    return NextResponse.json({
      success: true,
      message: "Student updated successfully",
      data: stripBiometrics(updated),
    });
  } catch (error: any) {
    console.error("Error updating student:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update student" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, profile } = authResult.auth;

    const { searchParams } = new URL(request.url);
    let id = searchParams.get("id");
    let mode = searchParams.get("mode") || "deactivate";

    if (!id) {
      const body = await request.json().catch(() => ({}));
      id = body.id || null;
      if (body.mode) mode = body.mode;
    }

    if (!id) {
      return NextResponse.json(
        { error: "Student ID is required" },
        { status: 400 }
      );
    }

    if (mode === "purge_biometrics" || mode === "deactivate") {
      await db.from("face_samples").delete().eq("student_id", id);

      const updates: Record<string, unknown> = {
        face_registered: false,
        face_embedding: null,
        face_embedding_updated_at: null,
        biometric_consent: false,
        biometric_consent_at: null,
      };
      if (mode === "deactivate") {
        updates.enrollment_status = "inactive";
      }

      const { error } = await db.from("students").update(updates).eq("id", id);
      if (error && isSchemaMissingError(error) && mode === "deactivate") {
        const { error: fallbackErr } = await db
          .from("students")
          .update({
            face_registered: false,
            face_embedding: null,
            face_embedding_updated_at: null,
          })
          .eq("id", id);
        if (fallbackErr) throw fallbackErr;
      } else if (error) {
        throw error;
      }

      return NextResponse.json({
        success: true,
        message:
          mode === "deactivate"
            ? "Student deactivated and biometric data purged (attendance history preserved)"
            : "Biometric face templates purged (student and attendance records preserved)",
      });
    }

    // Permanent deletion: strictly Admin only
    if (profile.role !== "admin") {
      return NextResponse.json(
        { error: "Only administrators can permanently delete student records" },
        { status: 403 }
      );
    }

    const { error } = await db.from("students").delete().eq("id", id);
    if (error) throw error;

    return NextResponse.json({
      success: true,
      message: "Student and associated records permanently deleted",
    });
  } catch (error: any) {
    console.error("Error deleting student:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to delete student" },
      { status: 500 }
    );
  }
}
