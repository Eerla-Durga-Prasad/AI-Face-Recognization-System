import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { normalizeStudentRecord } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, profile, user } = authResult.auth;

    const { searchParams } = new URL(request.url);
    const today = new Date().toISOString().split("T")[0];
    const defaultStart = new Date(Date.now() - 29 * 86400000)
      .toISOString()
      .split("T")[0];

    const startDate = searchParams.get("startDate") || defaultStart;
    const endDate = searchParams.get("endDate") || today;
    const departmentId = searchParams.get("departmentId") || "";

    let ownStudentId: string | null = null;
    if (profile.role === "student") {
      const { data: ownStudent } = await db
        .from("students")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();
      ownStudentId = ownStudent?.id || null;
      if (!ownStudentId) {
        return NextResponse.json({
          success: true,
          data: {
            summary: {
              totalRecords: 0,
              presentCount: 0,
              absentCount: 0,
              lateCount: 0,
              excusedCount: 0,
              avgAttendancePercentage: 0,
              peakHour: "N/A",
              topDepartment: "N/A",
            },
            daily: [],
            weekly: [],
            monthly: [],
            department: [],
            hourly: [],
            studentBreakdown: [],
          },
        });
      }
    }

    let attQuery = db
      .from("attendance")
      .select(
        `
        id, student_id, date, time, status, confidence_score,
        students!attendance_student_id_fkey(
          id, roll_number, department_id,
          profiles!students_user_id_fkey(full_name),
          departments(id, name, code)
        )
      `
      )
      .gte("date", startDate)
      .lte("date", endDate)
      .order("date", { ascending: true });

    if (ownStudentId) {
      attQuery = attQuery.eq("student_id", ownStudentId);
    }

    const [attRes, deptsRes, studentsRes] = await Promise.all([
      attQuery,
      db.from("departments").select("id, name, code").order("name"),
      ownStudentId
        ? db
            .from("students")
            .select("id, roll_number, department_id, profiles!students_user_id_fkey(full_name)")
            .eq("id", ownStudentId)
        : db
            .from("students")
            .select("id, roll_number, department_id, profiles!students_user_id_fkey(full_name)"),
    ]);

    if (attRes.error) throw attRes.error;

    let records = (attRes.data || []).map((r: any) => ({
      ...r,
      students: r.students ? normalizeStudentRecord(r.students) : null,
    }));

    if (departmentId) {
      records = records.filter((r: any) => r.students?.department_id === departmentId);
    }

    const totalRecords = records.length;
    const presentCount = records.filter((r: any) => r.status === "present").length;
    const lateCount = records.filter((r: any) => r.status === "late").length;
    const absentCount = records.filter((r: any) => r.status === "absent").length;
    const excusedCount = records.filter((r: any) => r.status === "excused").length;

    const avgAttendancePercentage =
      totalRecords > 0
        ? Math.round(((presentCount + lateCount) / totalRecords) * 1000) / 10
        : 0;

    // Daily trend
    const dailyMap = new Map<
      string,
      { date: string; present: number; absent: number; late: number; total: number }
    >();
    for (const r of records) {
      const entry = dailyMap.get(r.date) || {
        date: r.date,
        present: 0,
        absent: 0,
        late: 0,
        total: 0,
      };
      entry.total += 1;
      if (r.status === "present") entry.present += 1;
      else if (r.status === "late") entry.late += 1;
      else if (r.status === "absent") entry.absent += 1;
      dailyMap.set(r.date, entry);
    }
    const daily = Array.from(dailyMap.values()).map((d) => ({
      ...d,
      label: new Date(`${d.date}T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      }),
      percentage: d.total > 0 ? Math.round(((d.present + d.late) / d.total) * 100) : 0,
    }));

    // Weekly grouping
    const weeklyMap = new Map<
      string,
      { week: string; present: number; absent: number; late: number; total: number }
    >();
    for (const r of records) {
      const dt = new Date(`${r.date}T00:00:00`);
      const weekStart = new Date(dt);
      weekStart.setDate(dt.getDate() - dt.getDay());
      const key = weekStart.toISOString().split("T")[0];
      const entry = weeklyMap.get(key) || {
        week: `Wk ${weekStart.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`,
        present: 0,
        absent: 0,
        late: 0,
        total: 0,
      };
      entry.total += 1;
      if (r.status === "present") entry.present += 1;
      else if (r.status === "late") entry.late += 1;
      else if (r.status === "absent") entry.absent += 1;
      weeklyMap.set(key, entry);
    }
    const weekly = Array.from(weeklyMap.values()).map((w) => ({
      ...w,
      percentage: w.total > 0 ? Math.round(((w.present + w.late) / w.total) * 100) : 0,
    }));

    // Monthly grouping
    const monthlyMap = new Map<
      string,
      { month: string; present: number; absent: number; late: number; total: number }
    >();
    for (const r of records) {
      const dt = new Date(`${r.date}T00:00:00`);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      const label = dt.toLocaleDateString("en-US", { month: "short", year: "numeric" });
      const entry = monthlyMap.get(key) || {
        month: label,
        present: 0,
        absent: 0,
        late: 0,
        total: 0,
      };
      entry.total += 1;
      if (r.status === "present") entry.present += 1;
      else if (r.status === "late") entry.late += 1;
      else if (r.status === "absent") entry.absent += 1;
      monthlyMap.set(key, entry);
    }
    const monthly = Array.from(monthlyMap.values()).map((m) => ({
      ...m,
      percentage: m.total > 0 ? Math.round(((m.present + m.late) / m.total) * 100) : 0,
    }));

    // Department breakdown
    const allStudents = (studentsRes.data || []).map(normalizeStudentRecord);
    const department = (deptsRes.data || []).map((dept) => {
      const deptStudents = allStudents.filter((s: any) => s.department_id === dept.id);
      const deptRecs = records.filter(
        (r: any) => r.students?.department_id === dept.id
      );
      const deptPresent = deptRecs.filter(
        (r: any) => r.status === "present" || r.status === "late"
      ).length;
      return {
        id: dept.id,
        name: dept.code || dept.name,
        fullName: dept.name,
        code: dept.code,
        studentsCount: deptStudents.length,
        totalRecords: deptRecs.length,
        presentCount: deptPresent,
        percentage:
          deptRecs.length > 0
            ? Math.round((deptPresent / deptRecs.length) * 100)
            : 0,
      };
    });

    // Hourly distribution
    const hourMap = new Map<string, number>();
    for (const r of records) {
      if (!r.time) continue;
      const hourPart = Number(String(r.time).split(":")[0]);
      if (!Number.isFinite(hourPart)) continue;
      const label = `${String(hourPart).padStart(2, "0")}:00`;
      hourMap.set(label, (hourMap.get(label) || 0) + 1);
    }
    const hourly = Array.from(hourMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([time, count]) => ({ time, records: count }));

    let peakHour = "N/A";
    if (hourly.length > 0) {
      const top = hourly.reduce((a, b) => (b.records > a.records ? b : a));
      peakHour = top.time;
    }

    const activeDepts = department.filter((d) => d.totalRecords > 0);
    const topDepartment =
      activeDepts.length > 0
        ? activeDepts.reduce((a, b) => (b.percentage > a.percentage ? b : a)).code
        : "N/A";

    // Student breakdown
    const studentMap = new Map<
      string,
      { id: string; name: string; rollNumber: string; present: number; total: number }
    >();
    for (const r of records) {
      const sid = r.student_id;
      const entry = studentMap.get(sid) || {
        id: sid,
        name: r.students?.display_name || "Unknown",
        rollNumber: r.students?.roll_number || "N/A",
        present: 0,
        total: 0,
      };
      entry.total += 1;
      if (r.status === "present" || r.status === "late") entry.present += 1;
      studentMap.set(sid, entry);
    }
    const studentBreakdown = Array.from(studentMap.values())
      .map((s) => ({
        ...s,
        percentage: s.total > 0 ? Math.round((s.present / s.total) * 100) : 0,
      }))
      .sort((a, b) => b.percentage - a.percentage);

    return NextResponse.json({
      success: true,
      data: {
        summary: {
          totalRecords,
          presentCount,
          absentCount,
          lateCount,
          excusedCount,
          avgAttendancePercentage,
          peakHour,
          topDepartment,
        },
        daily,
        weekly,
        monthly,
        department,
        hourly,
        studentBreakdown,
      },
    });
  } catch (error: any) {
    console.error("Error computing analytics:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load analytics" },
      { status: 500 }
    );
  }
}
