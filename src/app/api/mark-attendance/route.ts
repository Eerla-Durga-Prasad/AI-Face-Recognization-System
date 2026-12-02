import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  getTeacherAssignedClassIds,
  isSchemaMissingError,
  loadSystemConfig,
  normalizeStudentRecord,
  resolveAttendanceReferences,
  resolveStudentForAuthUser,
} from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, profile, user } = authResult.auth;

    const rate = checkRateLimit(`mark-att:${user.id}`, 90, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many attendance submissions. Please wait." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const studentId = String(body.studentId || "").trim();
    const requestedStatus = String(body.status || "present").toLowerCase();
    const recognitionMethod = String(
      body.recognitionMethod || "face_recognition"
    );
    const confidence =
      typeof body.confidence === "number" ? body.confidence : null;
    const sessionId = body.sessionId ? String(body.sessionId) : null;
    const serverNow = new Date();
    const serverDate = serverNow.toISOString().split("T")[0];
    const serverTime = serverNow.toTimeString().split(" ")[0];
    const date =
      recognitionMethod === "manual" && typeof body.date === "string" && body.date
        ? body.date
        : serverDate;
    const time =
      recognitionMethod === "manual" && typeof body.time === "string" && body.time
        ? body.time
        : serverTime;
    const deviceInfo = String(body.deviceInfo || "web-scanner").slice(0, 120);
    const browserInfo = String(body.browserInfo || "browser").slice(0, 120);
    const notes = typeof body.notes === "string" ? body.notes.trim() : null;

    if (!studentId) {
      return NextResponse.json(
        { error: "studentId is required" },
        { status: 400 }
      );
    }

    if (!["present", "absent", "late", "excused"].includes(requestedStatus)) {
      return NextResponse.json(
        { error: "Invalid attendance status" },
        { status: 400 }
      );
    }

    const config = await loadSystemConfig(db);
    if (recognitionMethod === "face_recognition") {
      // Derive minimum similarity score cleanly from configured distance threshold
      const minConfFromDistance = Math.round(
        (1 - config.recognitionDistanceThreshold) * 100
      );
      const minConf = Math.max(35, Math.min(minConfFromDistance, config.confidenceThreshold));
      if (confidence === null || confidence < minConf) {
        return NextResponse.json(
          {
            error:
              "Recognition confidence is insufficient to mark attendance automatically. Use manual verification instead.",
          },
          { status: 422 }
        );
      }
    }

    let sessionRecord: any = null;
    if (sessionId) {
      const { data: sess, error: sessErr } = await db
        .from("attendance_sessions")
        .select("id, status, class_id, subject_id, teacher_id")
        .eq("id", sessionId)
        .maybeSingle();

      if (sessErr || !sess) {
        return NextResponse.json(
          { error: "Selected attendance session does not exist" },
          { status: 404 }
        );
      }
      if (sess.status !== "active") {
        return NextResponse.json(
          {
            error: `Cannot mark attendance on a ${sess.status} session. Select or start an active session.`,
          },
          { status: 409 }
        );
      }
      sessionRecord = sess;
    }

    // Fetch student to validate existence, enrollment status, consent, and class context
    const { data: student, error: studentErr } = await db
      .from("students")
      .select(
        "id, user_id, roll_number, department_id, class_id, year, semester, section, biometric_consent, face_registered, enrollment_status"
      )
      .eq("id", studentId)
      .maybeSingle();

    if (studentErr || !student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    if (student.enrollment_status === "inactive") {
      return NextResponse.json(
        { error: "Student enrollment is inactive" },
        { status: 422 }
      );
    }

    if (
      recognitionMethod === "face_recognition" &&
      (!student.face_registered || student.biometric_consent === false)
    ) {
      return NextResponse.json(
        {
          error:
            "Student does not have active consented facial enrollment. Use manual attendance instead.",
        },
        { status: 422 }
      );
    }

    const { subjectId, classId } = await resolveAttendanceReferences(db, {
      subjectId: body.subjectId || sessionRecord?.subject_id,
      classId: body.classId || sessionRecord?.class_id,
      departmentId: student.department_id,
      studentClassId: student.class_id,
      teacherId: user.id,
      year: student.year,
      semester: student.semester,
      section: student.section,
    });

    if (profile.role === "teacher") {
      const assignedClassIds = await getTeacherAssignedClassIds(db, user.id);
      const authorizedClass =
        assignedClassIds.includes(classId) ||
        (sessionRecord && sessionRecord.teacher_id === user.id);
      if (!authorizedClass) {
        return NextResponse.json(
          {
            error:
              "Forbidden: teachers can only mark attendance for their assigned classes",
          },
          { status: 403 }
        );
      }
    }

    // Check duplicate for same session OR same (student, subject, date)
    if (sessionId) {
      const { data: existingSession, error: sessCheckErr } = await db
        .from("attendance")
        .select("id")
        .eq("student_id", studentId)
        .eq("session_id", sessionId)
        .maybeSingle();

      if (!sessCheckErr && existingSession) {
        return NextResponse.json(
          {
            success: false,
            duplicate: true,
            message: "Attendance already recorded for this session",
          },
          { status: 409 }
        );
      }
    }

    const { data: existingSubjectDate } = await db
      .from("attendance")
      .select("id")
      .eq("student_id", studentId)
      .eq("subject_id", subjectId)
      .eq("date", date)
      .maybeSingle();

    if (existingSubjectDate) {
      return NextResponse.json(
        {
          success: false,
          duplicate: true,
          message: "Attendance already recorded for this student, subject, and date",
        },
        { status: 409 }
      );
    }

    const baseRow = {
      student_id: studentId,
      subject_id: subjectId,
      teacher_id: user.id,
      class_id: classId,
      date,
      time,
      status: requestedStatus,
      confidence_score: confidence,
      marked_by: user.id,
      device_info: deviceInfo,
      browser_info: browserInfo,
    };

    const extendedRow = {
      ...baseRow,
      session_id: sessionId,
      recognition_method: recognitionMethod,
      notes,
    };

    let inserted: any = null;
    const extInsert = await db
      .from("attendance")
      .insert([extendedRow])
      .select("*")
      .single();

    if (!extInsert.error) {
      inserted = extInsert.data;
    } else if (isSchemaMissingError(extInsert.error)) {
      const baseInsert = await db
        .from("attendance")
        .insert([baseRow])
        .select("*")
        .single();
      if (baseInsert.error) {
        if (baseInsert.error.code === "23505") {
          return NextResponse.json(
            {
              success: false,
              duplicate: true,
              message: "Duplicate attendance prevented by database constraint",
            },
            { status: 409 }
          );
        }
        throw baseInsert.error;
      }
      inserted = baseInsert.data;
    } else {
      if (extInsert.error.code === "23505") {
        return NextResponse.json(
          {
            success: false,
            duplicate: true,
            message: "Duplicate attendance prevented by database constraint",
          },
          { status: 409 }
        );
      }
      throw extInsert.error;
    }

    // Create optional notification for student if linked to an auth user
    if (student.user_id) {
      await db.from("notifications").insert([
        {
          user_id: student.user_id,
          title: "Attendance Recorded",
          message: `Your attendance was marked as ${requestedStatus} on ${date} at ${time}.`,
          type: requestedStatus === "absent" ? "warning" : "success",
        },
      ]);
    }

    return NextResponse.json(
      {
        success: true,
        message: "Attendance marked successfully",
        data: inserted,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("Error marking attendance:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to record attendance" },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, serviceDb, profile, user } = authResult.auth;

    const { searchParams } = new URL(request.url);
    const studentId = searchParams.get("studentId");
    const date = searchParams.get("date");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const departmentId = searchParams.get("departmentId");
    const subjectId = searchParams.get("subjectId");
    const sessionId = searchParams.get("sessionId");
    const status = searchParams.get("status");
    const search = (searchParams.get("search") || "").trim().toLowerCase();

    let ownStudentId: string | null = null;
    const queryDb = profile.role === "student" ? serviceDb || db : db;

    if (profile.role === "student") {
      const ownStudent = await resolveStudentForAuthUser(
        db,
        serviceDb,
        user.id,
        user.email
      );

      if (!ownStudent) {
        return NextResponse.json({
          success: true,
          data: [],
          summary: { total: 0, present: 0, absent: 0, late: 0, excused: 0, percentage: 0 },
        });
      }
      ownStudentId = ownStudent.id;
    }

    let teacherAssignedClassIds: string[] | null = null;
    if (profile.role === "teacher") {
      teacherAssignedClassIds = await getTeacherAssignedClassIds(db, user.id);
    }

    let query = queryDb
      .from("attendance")
      .select(
        `
        *,
        students!attendance_student_id_fkey(
          id, roll_number, full_name, registration_number, department_id, year, semester, section,
          profiles!students_user_id_fkey(full_name, email),
          departments(id, name, code)
        ),
        subjects(id, name, code),
        classes(id, name, section)
      `
      )
      .order("date", { ascending: false })
      .order("time", { ascending: false })
      .limit(500);

    if (ownStudentId) {
      query = query.eq("student_id", ownStudentId);
    } else if (studentId) {
      query = query.eq("student_id", studentId);
    }

    if (teacherAssignedClassIds) {
      if (teacherAssignedClassIds.length > 0) {
        query = query.or(
          `teacher_id.eq.${user.id},class_id.in.(${teacherAssignedClassIds.join(",")})`
        );
      } else {
        query = query.eq("teacher_id", user.id);
      }
    }

    if (date) query = query.eq("date", date);
    if (startDate) query = query.gte("date", startDate);
    if (endDate) query = query.lte("date", endDate);
    if (subjectId) query = query.eq("subject_id", subjectId);
    if (sessionId) query = query.eq("session_id", sessionId);
    if (status && status !== "all") query = query.eq("status", status);

    const { data, error } = await query;
    if (error) throw error;

    let records = (data || []).map((rec: any) => ({
      ...rec,
      students: rec.students ? normalizeStudentRecord(rec.students) : null,
    }));

    if (departmentId) {
      records = records.filter(
        (r: any) => r.students?.department_id === departmentId
      );
    }

    if (search) {
      records = records.filter((r: any) => {
        const name = (r.students?.display_name || "").toLowerCase();
        const roll = (r.students?.roll_number || "").toLowerCase();
        const reg = (r.students?.registration_number || "").toLowerCase();
        return (
          name.includes(search) ||
          roll.includes(search) ||
          reg.includes(search)
        );
      });
    }

    const total = records.length;
    const present = records.filter((r: any) => r.status === "present").length;
    const late = records.filter((r: any) => r.status === "late").length;
    const absent = records.filter((r: any) => r.status === "absent").length;
    const excused = records.filter((r: any) => r.status === "excused").length;

    return NextResponse.json({
      success: true,
      data: records,
      summary: {
        total,
        present,
        late,
        absent,
        excused,
        percentage: total > 0 ? Math.round(((present + late) / total) * 100) : 0,
      },
    });
  } catch (error: any) {
    console.error("Error fetching attendance:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load attendance records" },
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
    const status = String(body.status || "").toLowerCase();
    const notes = typeof body.notes === "string" ? body.notes.trim() : null;

    if (!id || !["present", "absent", "late", "excused"].includes(status)) {
      return NextResponse.json(
        { error: "Valid attendance id and status are required" },
        { status: 400 }
      );
    }

    if (profile.role === "teacher") {
      const { data: rec } = await db
        .from("attendance")
        .select("id, teacher_id, class_id")
        .eq("id", id)
        .maybeSingle();
      if (!rec) {
        return NextResponse.json({ error: "Attendance record not found" }, { status: 404 });
      }
      const assigned = await getTeacherAssignedClassIds(db, user.id);
      if (rec.teacher_id !== user.id && (!rec.class_id || !assigned.includes(rec.class_id))) {
        return NextResponse.json(
          { error: "Forbidden: record does not belong to your assigned classes" },
          { status: 403 }
        );
      }
    }

    const extRes = await db
      .from("attendance")
      .update({
        status,
        recognition_method: "correction",
        notes,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (!extRes.error) {
      return NextResponse.json({
        success: true,
        message: "Attendance record corrected",
        data: extRes.data,
      });
    }

    if (isSchemaMissingError(extRes.error)) {
      const baseRes = await db
        .from("attendance")
        .update({ status })
        .eq("id", id)
        .select("*")
        .single();
      if (baseRes.error) throw baseRes.error;
      return NextResponse.json({
        success: true,
        message: "Attendance status updated",
        data: baseRes.data,
      });
    }

    throw extRes.error;
  } catch (error: any) {
    console.error("Error updating attendance:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update attendance record" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }

    const { error } = await db.from("attendance").delete().eq("id", id);
    if (error) throw error;

    return NextResponse.json({
      success: true,
      message: "Attendance record deleted",
    });
  } catch (error: any) {
    console.error("Error deleting attendance:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to delete attendance record" },
      { status: 500 }
    );
  }
}
