import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import {
  getTeacherAssignedClassIds,
  isSchemaMissingError,
  normalizeStudentRecord,
  resolveStudentForAuthUser,
} from "@/lib/db-helpers";
import { isServiceRoleConfigured } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { profile, db, serviceDb, user } = authResult.auth;

    const today = new Date().toISOString().split("T")[0];
    const weekStartDate = new Date();
    weekStartDate.setDate(weekStartDate.getDate() - 6);
    const weekStart = weekStartDate.toISOString().split("T")[0];

    // Student-scoped dashboard
    if (profile.role === "student") {
      const reader = serviceDb || db;
      const studentRecord = await resolveStudentForAuthUser(
        db,
        serviceDb,
        user.id,
        user.email
      );

      if (!studentRecord) {
        return NextResponse.json({
          success: true,
          role: "student",
          data: {
            totalStudents: 1,
            enrolledFaces: 0,
            todayAttendance: 0,
            present: 0,
            absent: 0,
            late: 0,
            excused: 0,
            attendancePercentage: 0,
            activeSessions: 0,
            weeklyData: [],
            attendanceCalendar: [],
            departmentStats: [],
            recentLogs: [],
            recentRegistrations: [],
            studentRecord: null,
            biometrics: {
              linked: false,
              faceRegistered: false,
              biometricConsent: false,
              biometricConsentAt: null,
              faceUpdatedAt: null,
              sampleCount: 0,
            },
            systemStatus: {
              databaseConnected: true,
              serviceRoleConfigured: isServiceRoleConfigured(),
              faceRegistered: false,
            },
          },
        });
      }

      const [{ data: myAttendance }, { count: sampleCount }] = await Promise.all([
        reader
          .from("attendance")
          .select("*, subjects(name, code), classes(name, section)")
          .eq("student_id", studentRecord.id)
          .order("date", { ascending: false })
          .order("time", { ascending: false }),
        reader
          .from("face_samples")
          .select("id", { count: "exact", head: true })
          .eq("student_id", studentRecord.id),
      ]);

      const rows = myAttendance || [];
      const presentOnlyCount = rows.filter((r) => r.status === "present").length;
      const lateCount = rows.filter((r) => r.status === "late").length;
      const absentCount = rows.filter((r) => r.status === "absent").length;
      const excusedCount = rows.filter((r) => r.status === "excused").length;
      const effectivePresent = presentOnlyCount + lateCount;
      const totalSessions = rows.length;

      const weeklyData = buildWeeklySeries(rows, 7);
      const attendanceCalendar = rows.slice(0, 90).map((r) => ({
        date: r.date,
        status: r.status,
        subject: r.subjects?.name || "General",
        time: r.time,
      }));

      const normalizedStudent = normalizeStudentRecord({
        ...studentRecord,
        profiles: profile,
      });

      return NextResponse.json({
        success: true,
        role: "student",
        data: {
          totalStudents: 1,
          enrolledFaces: studentRecord.face_registered ? 1 : 0,
          todayAttendance: rows.filter((r) => r.date === today).length,
          present: presentOnlyCount,
          absent: absentCount,
          late: lateCount,
          excused: excusedCount,
          attendancePercentage:
            totalSessions > 0
              ? Math.round((effectivePresent / totalSessions) * 100)
              : 0,
          activeSessions: 0,
          weeklyData,
          attendanceCalendar,
          departmentStats: [],
          recentLogs: rows.slice(0, 10),
          recentRegistrations: [],
          studentRecord: normalizedStudent,
          biometrics: {
            linked: true,
            faceRegistered: Boolean(studentRecord.face_registered),
            biometricConsent: Boolean(studentRecord.biometric_consent),
            biometricConsentAt: studentRecord.biometric_consent_at || null,
            faceUpdatedAt: studentRecord.face_embedding_updated_at || null,
            sampleCount: sampleCount ?? 0,
          },
          systemStatus: {
            databaseConnected: true,
            serviceRoleConfigured: isServiceRoleConfigured(),
            faceRegistered: Boolean(studentRecord.face_registered),
          },
        },
      });
    }

    // Teacher-scoped or Admin-wide dashboard
    const assignedClassIds =
      profile.role === "teacher" ? await getTeacherAssignedClassIds(db, user.id) : null;

    if (assignedClassIds && assignedClassIds.length === 0) {
      return NextResponse.json({
        success: true,
        role: profile.role,
        data: {
          totalStudents: 0,
          enrolledFaces: 0,
          todayAttendance: 0,
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
          attendancePercentage: 0,
          activeSessions: 0,
          weeklyData: buildWeeklySeries([], 7),
          departmentStats: [],
          recentLogs: [],
          recentRegistrations: [],
          adminCounts: null,
          systemStatus: {
            databaseConnected: true,
            serviceRoleConfigured: isServiceRoleConfigured(),
            sessionsTableAvailable: true,
          },
        },
      });
    }

    let studentsQuery = db
      .from("students")
      .select(
        "*, profiles!students_user_id_fkey(full_name, email, avatar_url), departments(id, name, code)"
      )
      .order("created_at", { ascending: false });

    let weekAttQuery = db
      .from("attendance")
      .select("id, student_id, date, time, status, confidence_score")
      .gte("date", weekStart)
      .lte("date", today);

    let recentLogsQuery = db
      .from("attendance")
      .select(
        `
        id, student_id, date, time, status, confidence_score, created_at,
        students!attendance_student_id_fkey(
          id, roll_number, full_name, department_id,
          profiles!students_user_id_fkey(full_name, email)
        ),
        subjects(name, code)
      `
      )
      .order("created_at", { ascending: false })
      .limit(8);

    if (assignedClassIds) {
      studentsQuery = studentsQuery.in("class_id", assignedClassIds);
      weekAttQuery = weekAttQuery.in("class_id", assignedClassIds);
      recentLogsQuery = recentLogsQuery.in("class_id", assignedClassIds);
    }

    const [studentsRes, weekAttRes, deptsRes, recentLogsRes] = await Promise.all([
      studentsQuery,
      weekAttQuery,
      db.from("departments").select("id, name, code").order("name"),
      recentLogsQuery,
    ]);

    if (studentsRes.error) throw studentsRes.error;

    const students = (studentsRes.data || []).map(normalizeStudentRecord);
    const weekAtt = weekAttRes.data || [];
    const todayAttendance = weekAtt.filter((a) => a.date === today);

    const presentTodayIds = new Set(
      todayAttendance.filter((a) => a.status === "present").map((a) => a.student_id)
    );
    const lateTodayIds = new Set(
      todayAttendance.filter((a) => a.status === "late").map((a) => a.student_id)
    );
    const absentTodayIds = new Set(
      todayAttendance.filter((a) => a.status === "absent").map((a) => a.student_id)
    );
    const excusedTodayIds = new Set(
      todayAttendance.filter((a) => a.status === "excused").map((a) => a.student_id)
    );

    const totalCount = students.length;
    const enrolledFaces = students.filter((s: any) => s.face_registered).length;
    const present = presentTodayIds.size;
    const late = lateTodayIds.size;
    const excused = excusedTodayIds.size;
    const markedTodayIds = new Set([
      ...presentTodayIds,
      ...lateTodayIds,
      ...absentTodayIds,
      ...excusedTodayIds,
    ]);
    const absent =
      absentTodayIds.size > 0
        ? absentTodayIds.size
        : Math.max(0, totalCount - markedTodayIds.size);

    const weeklyData = buildWeeklySeries(weekAtt, 7);

    const deptStats = (deptsRes.data || []).map((dept) => {
      const deptStudentIds = new Set(
        students
          .filter((s: any) => s.department_id === dept.id)
          .map((s: any) => s.id)
      );
      const total = deptStudentIds.size;
      const deptPresent = Array.from(presentTodayIds).filter((id) =>
        deptStudentIds.has(id)
      ).length;
      return {
        department: dept.name,
        code: dept.code,
        total,
        present: deptPresent,
        percentage: total > 0 ? Math.round((deptPresent / total) * 100) : 0,
      };
    });

    let activeSessions = 0;
    let sessQuery = db
      .from("attendance_sessions")
      .select("id", { count: "exact", head: true })
      .eq("status", "active");
    if (assignedClassIds) {
      sessQuery = sessQuery.or(
        `teacher_id.eq.${user.id},class_id.in.(${assignedClassIds.join(",")})`
      );
    }
    const { count: sessCount, error: sessError } = await sessQuery;
    if (!sessError && typeof sessCount === "number") {
      activeSessions = sessCount;
    } else if (sessError && !isSchemaMissingError(sessError)) {
      console.warn("Sessions query warning:", sessError.message);
    }

    let adminCounts: {
      totalTeachers: number;
      totalDepartments: number;
      totalClasses: number;
    } | null = null;

    if (profile.role === "admin") {
      const [teachersRes, classesRes] = await Promise.all([
        (serviceDb || db)
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "teacher"),
        db.from("classes").select("id", { count: "exact", head: true }),
      ]);
      adminCounts = {
        totalTeachers: teachersRes.count ?? 0,
        totalDepartments: (deptsRes.data || []).length,
        totalClasses: classesRes.count ?? 0,
      };
    }

    const effectivePresent = present + late;

    return NextResponse.json({
      success: true,
      role: profile.role,
      data: {
        totalStudents: totalCount,
        enrolledFaces,
        todayAttendance: todayAttendance.length,
        present,
        absent,
        late,
        excused,
        attendancePercentage:
          totalCount > 0
            ? Math.round((effectivePresent / totalCount) * 100)
            : 0,
        activeSessions,
        weeklyData,
        departmentStats: deptStats,
        recentLogs: recentLogsRes.data || [],
        recentRegistrations: students.slice(0, 5).map((s: any) => ({
          id: s.id,
          name: s.display_name,
          roll_number: s.roll_number,
          department: s.departments?.name || "Unassigned",
          face_registered: s.face_registered,
          created_at: s.created_at,
        })),
        adminCounts,
        systemStatus: {
          databaseConnected: true,
          serviceRoleConfigured: isServiceRoleConfigured(),
          sessionsTableAvailable: !sessError,
        },
      },
    });
  } catch (error: any) {
    console.error("Error fetching dashboard data:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load dashboard data" },
      { status: 500 }
    );
  }
}

function buildWeeklySeries(rows: any[], daysCount: number) {
  const series = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split("T")[0];
    const dayRows = rows.filter((r) => r.date === dateStr);
    series.push({
      date: dateStr,
      label: d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }),
      present: dayRows.filter((a) => a.status === "present").length,
      absent: dayRows.filter((a) => a.status === "absent").length,
      late: dayRows.filter((a) => a.status === "late").length,
    });
  }
  return series;
}
