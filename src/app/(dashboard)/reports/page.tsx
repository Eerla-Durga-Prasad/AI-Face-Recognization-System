"use client";

import { useState, useEffect, useCallback } from "react";
import {
  FileText,
  FileSpreadsheet,
  Download,
  Calendar,
  TrendingUp,
  Users,
  Building2,
  SlidersHorizontal,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  exportReportAsCSV,
  exportReportAsExcel,
  exportReportAsPDF,
  type ReportPayload,
} from "@/lib/export-reports";
import {
  Button,
  Card,
  Badge,
  Input,
  Select,
  Skeleton,
  EmptyState,
} from "@/components/ui";
import type { Department, Student } from "@/types";

const REPORT_TYPES = [
  {
    id: "daily",
    title: "Daily Report",
    description: "Session attendance for a specific date",
    icon: Calendar,
  },
  {
    id: "weekly",
    title: "Weekly Report",
    description: "7-day consolidated attendance summary",
    icon: TrendingUp,
  },
  {
    id: "monthly",
    title: "Monthly Report",
    description: "30-day attendance totals and rates",
    icon: FileText,
  },
  {
    id: "department",
    title: "Department Report",
    description: "Filter records by academic department",
    icon: Building2,
  },
  {
    id: "student",
    title: "Individual Student Report",
    description: "Per-student attendance history & ratio",
    icon: Users,
  },
  {
    id: "custom",
    title: "Custom Date Range",
    description: "Flexible start and end date report",
    icon: SlidersHorizontal,
  },
];

function toLocalISODate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function ReportsPage() {
  const { profile } = useAuth();
  const isStaff = profile?.role !== "student";
  const today = toLocalISODate(new Date());

  const [reportType, setReportType] = useState("daily");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [departmentId, setDepartmentId] = useState("");
  const [studentId, setStudentId] = useState("");

  const [departments, setDepartments] = useState<Department[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  const selectReportPreset = (typeId: string) => {
    setReportType(typeId);
    const now = new Date();
    const end = toLocalISODate(now);
    if (typeId === "daily") {
      setStartDate(end);
      setEndDate(end);
    } else if (typeId === "weekly") {
      const w = new Date(now);
      w.setDate(w.getDate() - 6);
      setStartDate(toLocalISODate(w));
      setEndDate(end);
    } else if (typeId === "monthly") {
      const m = new Date(now);
      m.setDate(m.getDate() - 29);
      setStartDate(toLocalISODate(m));
      setEndDate(end);
    }
  };

  const generateReport = useCallback(async () => {
    if (startDate && endDate && startDate > endDate) {
      const msg = "Start date cannot be later than end date.";
      setError(msg);
      toast.error(msg);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        type: reportType,
        startDate,
        endDate,
      });
      if (departmentId) params.set("departmentId", departmentId);
      if (studentId) params.set("studentId", studentId);

      const res = await apiFetch<ReportPayload>(`/api/reports?${params.toString()}`);
      if (!res.ok) {
        const msg = res.data.error || "Failed to generate report";
        setError(msg);
        toast.error(msg);
        return;
      }
      setReport(res.data.data);
    } catch (err: any) {
      const msg = err?.message || "Failed to generate report";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [reportType, startDate, endDate, departmentId, studentId]);

  useEffect(() => {
    generateReport();
  }, [generateReport]);

  useEffect(() => {
    if (isStaff) {
      Promise.all([
        apiFetch<Department[]>("/api/departments"),
        apiFetch<Student[]>("/api/students"),
      ]).then(([dRes, sRes]) => {
        if (dRes.ok && Array.isArray(dRes.data.data)) setDepartments(dRes.data.data);
        if (sRes.ok && Array.isArray(sRes.data.data)) setStudents(sRes.data.data);
      });
    }
  }, [isStaff]);

  const handlePDF = () => {
    if (!report) return;
    try {
      exportReportAsPDF(report);
      toast.success("PDF report downloaded");
    } catch (err: any) {
      toast.error(err?.message || "Failed to export PDF report");
    }
  };

  const handleExcel = async () => {
    if (!report) return;
    setExportingExcel(true);
    try {
      await exportReportAsExcel(report);
      toast.success("Excel (.xlsx) report downloaded");
    } catch (err: any) {
      toast.error(err?.message || "Failed to export Excel report");
    } finally {
      setExportingExcel(false);
    }
  };

  const handleCSV = () => {
    if (!report || report.rows.length === 0) {
      toast.info("No rows to export");
      return;
    }
    try {
      exportReportAsCSV(report);
      toast.success("CSV report downloaded");
    } catch (err: any) {
      toast.error(err?.message || "Failed to export CSV report");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
            Attendance Reports
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Generate database-verified reports and export formatted PDF, Excel, or CSV files
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={generateReport}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleCSV}
            disabled={!report || report.rows.length === 0}
          >
            <Download className="h-4 w-4" />
            CSV
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleExcel}
            loading={exportingExcel}
            disabled={!report}
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel (.xlsx)
          </Button>
          <Button size="sm" onClick={handlePDF} disabled={!report}>
            <FileText className="h-4 w-4" />
            Export PDF
          </Button>
        </div>
      </div>

      {/* Report Type Selector */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.id}
            type="button"
            onClick={() => selectReportPreset(rt.id)}
            className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
              reportType === rt.id
                ? "bg-navy-700 border-cyan-500/50 shadow-lg shadow-blue-600/15"
                : "bg-navy-800/80 border-slate-800 hover:border-slate-700"
            }`}
          >
            <rt.icon
              className={`h-5 w-5 mb-2.5 ${
                reportType === rt.id ? "text-cyan-400" : "text-slate-400"
              }`}
            />
            <p className="text-xs sm:text-sm font-semibold text-white">{rt.title}</p>
            <p className="text-[11px] text-[#94A3B8] mt-1 line-clamp-2">
              {rt.description}
            </p>
          </button>
        ))}
      </div>

      {/* Filter Controls */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Input
            label="Start Date"
            type="date"
            value={startDate}
            onChange={(e) => {
              setReportType("custom");
              setStartDate(e.target.value);
            }}
          />
          <Input
            label="End Date"
            type="date"
            value={endDate}
            onChange={(e) => {
              setReportType("custom");
              setEndDate(e.target.value);
            }}
          />
          {isStaff && (
            <>
              <Select
                label="Department"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </Select>
              <Select
                label="Student"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
              >
                <option value="">All Students</option>
                {students.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.display_name} ({s.roll_number})
                  </option>
                ))}
              </Select>
            </>
          )}
        </div>
      </Card>

      {/* Report Preview */}
      {loading ? (
        <Skeleton className="h-80 w-full" />
      ) : error || !report ? (
        <Card>
          <EmptyState
            icon={<FileText className="h-8 w-8" />}
            title="Report unavailable"
            description={error || "Could not load report data."}
            action={
              <Button size="sm" variant="secondary" onClick={generateReport}>
                <RefreshCw className="h-4 w-4" />
                Retry
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-800">
            <div>
              <h2 className="text-lg font-bold text-white">
                {report.metadata.institution} — {report.metadata.title}
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Range: {report.metadata.dateRange.startDate} to{" "}
                {report.metadata.dateRange.endDate} • Generated:{" "}
                {new Date(report.metadata.generatedAt).toLocaleString()}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="info">{report.totals.totalRecords} Records</Badge>
              <Badge variant="success">{report.totals.present} Present</Badge>
              <Badge variant="warning">{report.totals.late} Late</Badge>
              <Badge variant="error">{report.totals.absent} Absent</Badge>
              <Badge variant="violet">{report.totals.attendancePercentage}% Rate</Badge>
            </div>
          </div>

          {report.summaryRows.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-7 w-7" />}
              title="No attendance records match this report filter"
              description="Adjust your date range, department, or student filter."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-175">
                <thead className="bg-navy-900 border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                      Student
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                      Roll No
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                      Department
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-[#94A3B8] uppercase">
                      Present
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-[#94A3B8] uppercase">
                      Late
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-[#94A3B8] uppercase">
                      Absent
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-[#94A3B8] uppercase">
                      Sessions
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-[#94A3B8] uppercase">
                      Attendance %
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs sm:text-sm">
                  {report.summaryRows.map((row, idx) => (
                    <tr key={`${row.rollNumber}-${row.studentName}-${idx}`}>
                      <td className="px-4 py-3 font-medium text-white">
                        {row.studentName}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {row.rollNumber}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{row.department}</td>
                      <td className="px-4 py-3 text-center text-emerald-400">
                        {row.present}
                      </td>
                      <td className="px-4 py-3 text-center text-amber-400">
                        {row.late}
                      </td>
                      <td className="px-4 py-3 text-center text-red-400">
                        {row.absent}
                      </td>
                      <td className="px-4 py-3 text-center text-slate-300">
                        {row.totalSessions}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Badge
                          variant={
                            row.attendancePercentage >= 75 ? "success" : "warning"
                          }
                        >
                          {row.attendancePercentage}%
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
