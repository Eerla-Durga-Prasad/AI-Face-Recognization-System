"use client";

import { Suspense, useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CalendarCheck,
  Search,
  RefreshCw,
  Download,
  Edit,
  Plus,
  ScanFace,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import { downloadCSV, formatDate } from "@/lib/utils";
import {
  Button,
  Card,
  Badge,
  StatCard,
  Input,
  Select,
  Modal,
  ConfirmDialog,
  EmptyState,
  Skeleton,
} from "@/components/ui";
import type { AttendanceStatus, Department, Student, Subject } from "@/types";

type DatePreset = "today" | "yesterday" | "week" | "month" | "custom";

function toLocalISODate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getRangeForPreset(preset: DatePreset): { start: string; end: string } {
  const now = new Date();
  const today = toLocalISODate(now);

  if (preset === "today") return { start: today, end: today };
  if (preset === "yesterday") {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const yStr = toLocalISODate(y);
    return { start: yStr, end: yStr };
  }
  if (preset === "week") {
    const w = new Date(now);
    w.setDate(w.getDate() - 6);
    return { start: toLocalISODate(w), end: today };
  }
  const m = new Date(now);
  m.setDate(1);
  return { start: toLocalISODate(m), end: today };
}

function AttendanceContent() {
  const searchParams = useSearchParams();
  const { profile } = useAuth();
  const role = profile?.role || "student";
  const isStaff = role === "admin" || role === "teacher";
  const isAdmin = role === "admin";

  const initialRange = getRangeForPreset("month");
  const [preset, setPreset] = useState<DatePreset>("month");
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const [departmentId, setDepartmentId] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
  const [debouncedSearch, setDebouncedSearch] = useState(searchParams.get("q") || "");
  const requestIdRef = useRef(0);

  const [records, setRecords] = useState<any[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    present: 0,
    late: 0,
    absent: 0,
    excused: 0,
    percentage: 0,
  });
  const [departments, setDepartments] = useState<Department[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);

  const [correctTarget, setCorrectTarget] = useState<any | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const applyPreset = (next: DatePreset) => {
    setPreset(next);
    if (next !== "custom") {
      const r = getRangeForPreset(next);
      setStartDate(r.start);
      setEndDate(r.end);
    }
  };

  const loadAttendance = useCallback(async () => {
    if (startDate && endDate && startDate > endDate) {
      toast.error("Start date cannot be after end date.");
      setLoading(false);
      return;
    }

    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (departmentId) params.set("departmentId", departmentId);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

      const res = await apiFetch<any>(`/api/mark-attendance?${params.toString()}`);
      if (reqId !== requestIdRef.current) return;

      if (res.ok) {
        setRecords(res.data.data || []);
        if ((res.data as any).summary) {
          setSummary((res.data as any).summary);
        }
      } else {
        toast.error(res.data.error || "Failed to load attendance records");
      }
    } catch (err: any) {
      if (reqId === requestIdRef.current) {
        toast.error(err?.message || "Failed to load attendance records");
      }
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [startDate, endDate, departmentId, statusFilter, debouncedSearch]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  useEffect(() => {
    apiFetch<Department[]>("/api/departments").then((r) => {
      if (r.ok && Array.isArray(r.data.data)) setDepartments(r.data.data);
    });
    if (isStaff) {
      apiFetch<Student[]>("/api/students").then((r) => {
        if (r.ok && Array.isArray(r.data.data)) setStudents(r.data.data);
      });
      apiFetch<Subject[]>("/api/subjects").then((r) => {
        if (r.ok && Array.isArray(r.data.data)) setSubjects(r.data.data);
      });
    }
  }, [isStaff]);

  useEffect(() => {
    const channel = supabase
      .channel("attendance-page-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance" },
        () => {
          loadAttendance();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadAttendance]);

  const handleExport = () => {
    if (records.length === 0) {
      toast.info("No records to export");
      return;
    }
    downloadCSV(
      records.map((r) => ({
        StudentName: r.students?.display_name || "Unknown",
        RollNumber: r.students?.roll_number || "N/A",
        RegistrationNumber: r.students?.registration_number || "-",
        Date: r.date,
        Time: r.time,
        Department: r.students?.departments?.name || "Unassigned",
        Subject: r.subjects?.name || "General",
        Class: r.classes?.name || "-",
        Status: r.status,
        Method: r.recognition_method || (r.confidence_score ? "face_recognition" : "manual"),
        Confidence: r.confidence_score ? `${Math.round(r.confidence_score)}%` : "-",
      })),
      `attendance-${startDate}-to-${endDate}`
    );
    toast.success("Attendance CSV exported");
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      const res = await apiFetch(
        `/api/mark-attendance?id=${encodeURIComponent(deleteId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        toast.error(res.data.error || "Delete failed");
        return;
      }
      toast.success("Attendance record removed");
      setDeleteId(null);
      loadAttendance();
    } catch (err: any) {
      toast.error(err?.message || "Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
            {role === "student" ? "My Attendance History" : "Attendance Management"}
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Track, filter, verify, and audit attendance records across sessions
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={loadAttendance}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          {isStaff && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setManualOpen(true)}
              >
                <Plus className="h-4 w-4" />
                Manual Entry
              </Button>
              <Link href="/face-recognition">
                <Button size="sm">
                  <ScanFace className="h-4 w-4" />
                  Live Scanner
                </Button>
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Sessions Recorded"
          value={summary.total}
          icon={<CalendarCheck className="h-5 w-5" />}
          color="blue"
        />
        <StatCard
          title="Present / Late"
          value={`${summary.present} / ${summary.late}`}
          icon={<CalendarCheck className="h-5 w-5" />}
          color="green"
        />
        <StatCard
          title="Absent / Excused"
          value={`${summary.absent} / ${summary.excused}`}
          icon={<CalendarCheck className="h-5 w-5" />}
          color="red"
        />
        <StatCard
          title="Attendance %"
          value={`${summary.percentage}%`}
          subtitle="(Present + Late) / Sessions"
          icon={<CalendarCheck className="h-5 w-5" />}
          color="purple"
        />
      </div>

      {/* Filter Toolbar */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["today", "Today"],
              ["yesterday", "Yesterday"],
              ["week", "This Week"],
              ["month", "This Month"],
              ["custom", "Custom Range"],
            ] as Array<[DatePreset, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                preset === key
                  ? "bg-blue-600/25 text-cyan-300 border border-cyan-500/40"
                  : "bg-navy-900 text-[#94A3B8] border border-slate-800 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <Input
            placeholder="Search student or roll no..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            icon={<Search className="h-4 w-4" />}
          />
          <Input
            type="date"
            aria-label="Start date"
            value={startDate}
            onChange={(e) => {
              setPreset("custom");
              setStartDate(e.target.value);
            }}
          />
          <Input
            type="date"
            aria-label="End date"
            value={endDate}
            onChange={(e) => {
              setPreset("custom");
              setEndDate(e.target.value);
            }}
          />
          {isStaff && (
            <Select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              aria-label="Filter by department"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          )}
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All Statuses</option>
            <option value="present">Present</option>
            <option value="late">Late</option>
            <option value="absent">Absent</option>
            <option value="excused">Excused</option>
          </Select>
        </div>
      </Card>

      {/* Attendance Table */}
      <Card className="p-0 overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : records.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck className="h-8 w-8" />}
            title="No attendance records for this filter"
            description="Adjust date range or filters, or start a live scan session to mark attendance."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-205">
              <thead className="bg-navy-900 border-b border-slate-800">
                <tr>
                  <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                    Student Name
                  </th>
                  <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                    Reg / Roll No
                  </th>
                  <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                    Date & Time
                  </th>
                  <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                    Department
                  </th>
                  <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                    Class / Session
                  </th>
                  <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                    Status
                  </th>
                  <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                    Method
                  </th>
                  {isStaff && (
                    <th className="px-5 py-3.5 text-right text-xs font-semibold text-[#94A3B8] uppercase">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs sm:text-sm">
                {records.map((rec) => {
                  const method =
                    rec.recognition_method ||
                    (rec.confidence_score ? "face_recognition" : "manual");
                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-white/2 transition-colors"
                    >
                      <td className="px-5 py-3.5 font-medium text-white">
                        {rec.students?.display_name || "Unknown"}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-slate-300">
                        {rec.students?.registration_number ||
                          rec.students?.roll_number ||
                          "-"}
                      </td>
                      <td className="px-5 py-3.5 text-slate-300">
                        <p>{formatDate(rec.date)}</p>
                        <p className="text-xs text-slate-500">{rec.time}</p>
                      </td>
                      <td className="px-5 py-3.5 text-slate-300">
                        {rec.students?.departments?.code ||
                          rec.students?.departments?.name ||
                          "N/A"}
                      </td>
                      <td className="px-5 py-3.5 text-slate-300">
                        <p>{rec.subjects?.name || "General"}</p>
                        <p className="text-xs text-slate-500">
                          {rec.classes?.name || "-"}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge
                          variant={
                            rec.status === "present"
                              ? "success"
                              : rec.status === "late"
                              ? "warning"
                              : rec.status === "absent"
                              ? "error"
                              : "info"
                          }
                          className="capitalize"
                        >
                          {rec.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="capitalize text-xs text-[#94A3B8]">
                          {method.replace("_", " ")}
                          {typeof rec.confidence_score === "number"
                            ? ` (${Math.round(rec.confidence_score)}%)`
                            : ""}
                        </span>
                      </td>
                      {isStaff && (
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label="Correct attendance"
                              onClick={() => setCorrectTarget(rec)}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            {isAdmin && (
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label="Delete attendance record"
                                onClick={() => setDeleteId(rec.id)}
                              >
                                <Trash2 className="h-4 w-4 text-red-400" />
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {correctTarget && (
        <CorrectionModal
          record={correctTarget}
          onClose={() => setCorrectTarget(null)}
          onSaved={() => {
            setCorrectTarget(null);
            loadAttendance();
          }}
        />
      )}

      {manualOpen && (
        <ManualAttendanceModal
          students={students}
          subjects={subjects}
          onClose={() => setManualOpen(false)}
          onSaved={() => {
            setManualOpen(false);
            loadAttendance();
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteId)}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        title="Delete Attendance Record"
        description="Are you sure you want to permanently remove this attendance entry?"
        confirmLabel="Delete Record"
        loading={deleting}
      />
    </div>
  );
}

function CorrectionModal({
  record,
  onClose,
  onSaved,
}: {
  record: any;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState<AttendanceStatus>(record.status);
  const [notes, setNotes] = useState(record.notes || "");
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch("/api/mark-attendance", {
        method: "PATCH",
        body: JSON.stringify({ id: record.id, status, notes }),
      });
      if (!res.ok) {
        toast.error(res.data.error || "Failed to update attendance");
        return;
      }
      toast.success("Attendance corrected successfully");
      onSaved();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update attendance");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Correct Attendance Entry"
      subtitle={`${record.students?.display_name || "Student"} — ${record.date}`}
      maxWidth="sm"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <Select
          label="Corrected Status"
          value={status}
          onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
        >
          <option value="present">Present</option>
          <option value="late">Late</option>
          <option value="absent">Absent</option>
          <option value="excused">Excused</option>
        </Select>
        <Input
          label="Reason / Correction Note"
          placeholder="e.g., Verified in classroom roll call"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Save Correction
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ManualAttendanceModal({
  students,
  subjects,
  onClose,
  onSaved,
}: {
  students: Student[];
  subjects: Subject[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [studentId, setStudentId] = useState(students[0]?.id || "");
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || "");
  const [date, setDate] = useState(toLocalISODate(new Date()));
  const [status, setStatus] = useState<AttendanceStatus>("present");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) {
      toast.error("Please select a student");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch("/api/mark-attendance", {
        method: "POST",
        body: JSON.stringify({
          studentId,
          subjectId: subjectId || null,
          date,
          status,
          recognitionMethod: "manual",
          notes,
        }),
      });
      if (!res.ok) {
        toast.error(res.data.error || res.data.message || "Could not record attendance");
        return;
      }
      toast.success("Manual attendance recorded");
      onSaved();
    } catch (err: any) {
      toast.error(err?.message || "Could not record attendance");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Manual Attendance Entry" maxWidth="sm">
      <form onSubmit={handleSave} className="space-y-4">
        <Select
          label="Student"
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          required
        >
          <option value="">Select Student</option>
          {students.map((s: any) => (
            <option key={s.id} value={s.id}>
              {s.display_name} ({s.roll_number})
            </option>
          ))}
        </Select>
        <Select
          label="Subject"
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
        >
          <option value="">General / Default Subject</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.code})
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
          <Select
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
          >
            <option value="present">Present</option>
            <option value="late">Late</option>
            <option value="absent">Absent</option>
            <option value="excused">Excused</option>
          </Select>
        </div>
        <Input
          label="Notes"
          placeholder="Optional note"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Record Attendance
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function AttendancePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-72 w-full" />
        </div>
      }
    >
      <AttendanceContent />
    </Suspense>
  );
}
