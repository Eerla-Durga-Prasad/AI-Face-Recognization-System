import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_CONFIDENCE_THRESHOLD,
  DEFAULT_RECOGNITION_DISTANCE_THRESHOLD,
} from "@/lib/constants";

export function isSchemaMissingError(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || "").toLowerCase();
  return (
    error.code === "42703" ||
    error.code === "42P01" ||
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache")
  );
}

export interface SystemConfig {
  systemName: string;
  recognitionDistanceThreshold: number;
  confidenceThreshold: number;
  faceRegistrationRequired: boolean;
  allowLateMark: boolean;
  lateThresholdMinutes: number;
  notificationsEnabled: boolean;
  cameraPreferences: {
    facingMode: "user" | "environment";
    resolution: string;
  };
}

export const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  systemName: "FaceTrack AI",
  recognitionDistanceThreshold: DEFAULT_RECOGNITION_DISTANCE_THRESHOLD,
  confidenceThreshold: DEFAULT_CONFIDENCE_THRESHOLD,
  faceRegistrationRequired: false,
  allowLateMark: true,
  lateThresholdMinutes: 15,
  notificationsEnabled: true,
  cameraPreferences: {
    facingMode: "user",
    resolution: "640x480",
  },
};

export async function loadSystemConfig(db: SupabaseClient): Promise<SystemConfig> {
  const { data } = await db.from("settings").select("key, value");
  if (!data) return DEFAULT_SYSTEM_CONFIG;

  const map = new Map<string, any>();
  for (const row of data) {
    map.set(row.key, row.value);
  }

  const getVal = (key: string, fallback: any) => {
    const entry = map.get(key);
    if (entry === undefined || entry === null) return fallback;
    if (typeof entry === "object" && "value" in entry) return entry.value;
    return entry;
  };

  const confidenceThreshold = Number(
    getVal("attendance_confidence_threshold", 0.7)
  );
  const normalizedConfidence =
    confidenceThreshold <= 1
      ? Math.round(confidenceThreshold * 100)
      : Math.round(confidenceThreshold);

  const distVal = Number(
    getVal(
      "recognition_distance_threshold",
      DEFAULT_RECOGNITION_DISTANCE_THRESHOLD
    )
  );

  const camPref = map.get("camera_preferences");

  return {
    systemName: String(getVal("system_name", DEFAULT_SYSTEM_CONFIG.systemName)),
    recognitionDistanceThreshold:
      Number.isFinite(distVal) && distVal > 0.2 && distVal < 1.0
        ? distVal
        : DEFAULT_RECOGNITION_DISTANCE_THRESHOLD,
    confidenceThreshold: Number.isFinite(normalizedConfidence)
      ? normalizedConfidence
      : DEFAULT_CONFIDENCE_THRESHOLD,
    faceRegistrationRequired: Boolean(
      getVal("face_registration_required", false)
    ),
    allowLateMark: Boolean(getVal("allow_late_mark", true)),
    lateThresholdMinutes: Number(getVal("late_threshold_minutes", 15)) || 15,
    notificationsEnabled: Boolean(getVal("notifications_enabled", true)),
    cameraPreferences:
      camPref && typeof camPref === "object"
        ? {
            facingMode: camPref.facingMode === "environment" ? "environment" : "user",
            resolution: String(camPref.resolution || "640x480"),
          }
        : DEFAULT_SYSTEM_CONFIG.cameraPreferences,
  };
}

/**
 * Ensures valid subject_id and class_id exist when recording attendance,
 * respecting the NOT NULL foreign keys in the base schema.
 */
export async function resolveAttendanceReferences(
  db: SupabaseClient,
  opts: {
    subjectId?: string | null;
    classId?: string | null;
    departmentId?: string | null;
    studentClassId?: string | null;
    teacherId: string;
    year?: number;
    semester?: number;
    section?: string;
  }
): Promise<{ subjectId: string; classId: string }> {
  let subjectId = opts.subjectId || "";
  let classId = opts.classId || opts.studentClassId || "";

  if (!subjectId) {
    const { data: existingSubjects } = await db
      .from("subjects")
      .select("id, department_id")
      .limit(10);

    const deptMatch = existingSubjects?.find(
      (s) => s.department_id === opts.departmentId
    );
    if (deptMatch) {
      subjectId = deptMatch.id;
    } else if (existingSubjects && existingSubjects.length > 0) {
      subjectId = existingSubjects[0].id;
    } else {
      const deptId = opts.departmentId || (await getAnyDepartmentId(db));
      const { data: created, error } = await db
        .from("subjects")
        .insert([
          {
            name: "General Attendance Session",
            code: `GEN-${Date.now().toString().slice(-5)}`,
            department_id: deptId,
            credits: 3,
          },
        ])
        .select("id")
        .single();
      if (error || !created) {
        throw new Error(
          error?.message || "No subject found or could be created for attendance."
        );
      }
      subjectId = created.id;
    }
  }

  if (!classId) {
    const { data: existingClasses } = await db
      .from("classes")
      .select("id, department_id")
      .limit(10);

    const deptMatch = existingClasses?.find(
      (c) => c.department_id === opts.departmentId
    );
    if (deptMatch) {
      classId = deptMatch.id;
    } else if (existingClasses && existingClasses.length > 0) {
      classId = existingClasses[0].id;
    } else {
      const deptId = opts.departmentId || (await getAnyDepartmentId(db));
      const { data: created, error } = await db
        .from("classes")
        .insert([
          {
            name: "General Class",
            section: opts.section || "A",
            year: opts.year || 1,
            semester: opts.semester || 1,
            department_id: deptId,
            teacher_id: opts.teacherId,
          },
        ])
        .select("id")
        .single();
      if (error || !created) {
        throw new Error(
          error?.message || "No class found or could be created for attendance."
        );
      }
      classId = created.id;
    }
  }

  return { subjectId, classId };
}

async function getAnyDepartmentId(db: SupabaseClient): Promise<string | null> {
  const { data } = await db.from("departments").select("id").limit(1).maybeSingle();
  return data?.id ?? null;
}

export function normalizeStudentRecord(student: any) {
  if (!student) return student;
  const fullName =
    student.full_name ||
    student.profiles?.full_name ||
    `Student (${student.roll_number})`;
  const email = student.email || student.profiles?.email || "";
  const phone = student.phone || student.profiles?.phone || "";
  const photoUrl = student.photo_url || student.profiles?.avatar_url || null;

  return {
    ...student,
    display_name: fullName,
    display_email: email,
    display_phone: phone,
    display_photo: photoUrl,
  };
}

/**
 * Resolves the student row belonging to an authenticated user.
 * If no direct user_id link exists yet, safely links an unlinked student record
 * whose verified email matches authUserEmail (using serviceDb when available).
 */
export async function resolveStudentForAuthUser(
  db: SupabaseClient,
  serviceDb: SupabaseClient | null,
  userId: string,
  authUserEmail?: string | null
) {
  const reader = serviceDb || db;
  const selectCols = "*, departments(id, name, code), classes(id, name, section, teacher_id)";

  const { data: directMatch } = await reader
    .from("students")
    .select(selectCols)
    .eq("user_id", userId)
    .maybeSingle();

  if (directMatch) return directMatch;

  const cleanEmail = (authUserEmail || "").trim().toLowerCase();
  if (!cleanEmail || !serviceDb) return null;

  const { data: emailMatch } = await serviceDb
    .from("students")
    .select(selectCols)
    .is("user_id", null)
    .ilike("email", cleanEmail)
    .maybeSingle();

  if (!emailMatch) return null;

  const { data: linked } = await serviceDb
    .from("students")
    .update({ user_id: userId })
    .eq("id", emailMatch.id)
    .is("user_id", null)
    .select(selectCols)
    .maybeSingle();

  return linked || emailMatch;
}

/**
 * Returns the class IDs assigned to a teacher user.
 */
export async function getTeacherAssignedClassIds(
  db: SupabaseClient,
  teacherId: string
): Promise<string[]> {
  const { data } = await db
    .from("classes")
    .select("id")
    .eq("teacher_id", teacherId);
  return (data || []).map((c: { id: string }) => c.id);
}
