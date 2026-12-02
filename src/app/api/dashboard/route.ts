import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { isSchemaMissingError, normalizeStudentRecord } from "@/lib/db-helpers";
import { isServiceRoleConfigured } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { profile, db, user } = authResult.auth;

    const today = new Date().toISOString().split("T")[0];
    const weekStartDate = new Date();
    weekStartDate.setDate(weekStartDate.getDate() - 6);
    const weekStart = weekStartDate.toISOString().split("T")[0];

    // Student-scoped dashboard
    if (profile.role === "student") {
      const { data: studentRecord } = await db
        .from("students")
        .select("*, departments(*), classes(*)")
        .eq("user_id", user.id)
        .maybeSingle();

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
            departmentStats: [],
            recentLogs: [],
            recentRegistrations: [],
            studentRecord: null,
            systemStatus: {
              databaseConnected: true,
              serviceRoleConfigured: isServiceRoleConfigured(),
              faceRegistered: false,
            },
          },
        });
      }

      const { data: myAttendance } = await db
        .from("attendance")
        .select("*, subjects(name, code), classes(name, section)")
        .eq("student_id", studentRecord.id)
        .order("date", { ascending: false })
        .order("time", { ascending: false });

      const rows = myAttendance || [];
      const presentCount = rows.filter(
        (r) => r.status === "present" || r.status === "late"
      ).length;
      const absentCount = rows.filter((r) => r.status === "absent").length;
      const lateCount = rows.filter((r) => r.status === "late").length;
      const excusedCount = rows.filter((r) => r.status === "excused").length;
      const totalSessions = rows.length;

      const weeklyData = buildWeeklySeries(rows, 7);

      return NextResponse.json({
        success: true,
        role: "student",
        data: {
          totalStudents: 1,
          enrolledFaces: studentRecord.face_registered ? 1 : 0,
          todayAttendance: rows.filter((r) => r.date === today).length,
          present: presentCount,
          absent: absentCount,
          late: lateCount,
          excused: excusedCount,
          attendancePercentage:
            totalSessions > 0
              ? Math.round((presentCount / totalSessions) * 100)
              : 0,
          activeSessions: 0,
          weeklyData,
          departmentStats: [],
          recentLogs: rows.slice(0, 10),
          recentRegistrations: [],
          studentRecord: normalizeStudentRecord(studentRecord),
          systemStatus: {
            databaseConnected: true,
            serviceRoleConfigured: isServiceRoleConfigured(),
            faceRegistered: Boolean(studentRecord.face_registered),
          },
        },
      });
    }

    // Admin / Teacher dashboard
    const [studentsRes, weekAttRes, deptsRes, recentLogsRes] = await Promise.all([
      db
        .from("students")
        .select(
          "*, profiles!students_user_id_fkey(full_name, email, avatar_url), departments(id, name, code)"
        )
        .order("created_at", { ascending: false }),
      db
        .from("attendance")
        .select("id, student_id, date, time, status, confidence_score")
        .gte("date", weekStart)
        .lte("date", today),
      db.from("departments").select("id, name, code").order("name"),
      db
        .from("attendance")
        .select(
          `
          id, student_id, date, time, status, confidence_score, created_at,
          students!attendance_student_id_fkey(
            id, roll_number, department_id,
            profiles!students_user_id_fkey(full_name, email)
          ),
          subjects(name, code)
        `
        )
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    if (studentsRes.error) throw studentsRes.error;

    const students = (studentsRes.data || []).map(normalizeStudentRecord);
    const weekAtt = weekAttRes.data || [];
    const todayAttendance = weekAtt.filter((a) => a.date === today);

    // Distinct students present/late/absent today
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

    // Optional active sessions count (if migration 001 applied)
    let activeSessions = 0;
    const { count: sessCount, error: sessError } = await db
      .from("attendance_sessions")
      .select("id", { count: "exact", head: true })
      .eq("status", "active");
    if (!sessError && typeof sessCount === "number") {
      activeSessions = sessCount;
    } else if (sessError && !isSchemaMissingError(sessError)) {
      console.warn("Sessions query warning:", sessError.message);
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
