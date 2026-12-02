import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { loadSystemConfig, normalizeStudentRecord } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, profile, user } = authResult.auth;

    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") || "daily";
    const today = new Date().toISOString().split("T")[0];

    let defaultStart = today;
    if (type === "weekly") {
      defaultStart = new Date(Date.now() - 6 * 86400000).toISOString().split("T")[0];
    } else if (type === "monthly") {
      defaultStart = new Date(Date.now() - 29 * 86400000).toISOString().split("T")[0];
    }

    const startDate = searchParams.get("startDate") || defaultStart;
    const endDate = searchParams.get("endDate") || today;
    const departmentId = searchParams.get("departmentId") || "";
    const studentId = searchParams.get("studentId") || "";

    let scopedStudentId = studentId;
    if (profile.role === "student") {
      const { data: ownStudent } = await db
        .from("students")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!ownStudent) {
        return NextResponse.json({
          success: true,
          data: {
            metadata: {
              reportType: type,
              title: "Personal Attendance Report",
              generatedAt: new Date().toISOString(),
              generatedBy: profile.full_name,
              dateRange: { startDate, endDate },
              institution: "FaceTrack AI",
            },
            totals: {
              totalRecords: 0,
              present: 0,
              absent: 0,
              late: 0,
              excused: 0,
              attendancePercentage: 0,
            },
            rows: [],
            summaryRows: [],
          },
        });
      }
      scopedStudentId = ownStudent.id;
    }

    let query = db
      .from("attendance")
      .select(
        `
        id, student_id, date, time, status, confidence_score,
        students!attendance_student_id_fkey(
          id, roll_number, department_id, year, section,
          profiles!students_user_id_fkey(full_name, email),
          departments(id, name, code)
        ),
        subjects(name, code),
        classes(name, section)
      `
      )
      .gte("date", startDate)
      .lte("date", endDate)
      .order("date", { ascending: false })
      .order("time", { ascending: false });

    if (scopedStudentId) {
      query = query.eq("student_id", scopedStudentId);
    }

    const [attRes, config] = await Promise.all([query, loadSystemConfig(db)]);
    if (attRes.error) throw attRes.error;

    let records = (attRes.data || []).map((r: any) => ({
      ...r,
      students: r.students ? normalizeStudentRecord(r.students) : null,
    }));

    if (departmentId) {
      records = records.filter((r: any) => r.students?.department_id === departmentId);
    }

    const present = records.filter((r: any) => r.status === "present").length;
    const late = records.filter((r: any) => r.status === "late").length;
    const absent = records.filter((r: any) => r.status === "absent").length;
    const excused = records.filter((r: any) => r.status === "excused").length;
    const totalRecords = records.length;

    const rows = records.map((r: any) => ({
      id: r.id,
      studentName: r.students?.display_name || "Unknown",
      rollNumber: r.students?.roll_number || "N/A",
      department: r.students?.departments?.name || "Unassigned",
      departmentCode: r.students?.departments?.code || "-",
      subject: r.subjects?.name || "General",
      className: r.classes?.name || `Year ${r.students?.year || "-"} ${r.students?.section || ""}`,
      date: r.date,
      time: r.time,
      status: r.status,
      method: r.recognition_method || (r.confidence_score ? "face_recognition" : "manual"),
      confidence:
        typeof r.confidence_score === "number"
          ? `${Math.round(r.confidence_score)}%`
          : "-",
    }));

    // Per-student summary
    const perStudent = new Map<
      string,
      {
        studentName: string;
        rollNumber: string;
        department: string;
        present: number;
        late: number;
        absent: number;
        excused: number;
        totalSessions: number;
      }
    >();

    for (const row of rows) {
      const key = `${row.rollNumber}-${row.studentName}`;
      const existing = perStudent.get(key) || {
        studentName: row.studentName,
        rollNumber: row.rollNumber,
        department: row.department,
        present: 0,
        late: 0,
        absent: 0,
        excused: 0,
        totalSessions: 0,
      };
      existing.totalSessions += 1;
      if (row.status === "present") existing.present += 1;
      else if (row.status === "late") existing.late += 1;
      else if (row.status === "absent") existing.absent += 1;
      else if (row.status === "excused") existing.excused += 1;
      perStudent.set(key, existing);
    }

    const summaryRows = Array.from(perStudent.values()).map((s) => ({
      ...s,
      attendancePercentage:
        s.totalSessions > 0
          ? Math.round(((s.present + s.late) / s.totalSessions) * 1000) / 10
          : 0,
    }));

    const titleMap: Record<string, string> = {
      daily: "Daily Attendance Report",
      weekly: "Weekly Attendance Report",
      monthly: "Monthly Attendance Report",
      department: "Department-Wise Attendance Report",
      student: "Individual Student Attendance Report",
      custom: "Custom Date Range Attendance Report",
    };

    return NextResponse.json({
      success: true,
      data: {
        metadata: {
          reportType: type,
          title: titleMap[type] || "Attendance Report",
          generatedAt: new Date().toISOString(),
          generatedBy: profile.full_name,
          dateRange: { startDate, endDate },
          institution: config.systemName || "FaceTrack AI",
        },
        totals: {
          totalRecords,
          uniqueStudents: summaryRows.length,
          present,
          late,
          absent,
          excused,
          attendancePercentage:
            totalRecords > 0
              ? Math.round(((present + late) / totalRecords) * 1000) / 10
              : 0,
        },
        rows,
        summaryRows,
      },
    });
  } catch (error: any) {
    console.error("Error generating report:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to generate report" },
      { status: 500 }
    );
  }
}
