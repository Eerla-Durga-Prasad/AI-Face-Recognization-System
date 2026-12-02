"use client";

import { Suspense, useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Plus,
  Search,
  Download,
  Eye,
  Edit,
  Trash2,
  Users,
  RefreshCw,
  ArrowUpDown,
  ScanFace,
  ShieldOff,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatDate, downloadCSV } from "@/lib/utils";
import {
  Button,
  Card,
  Badge,
  Avatar,
  EmptyState,
  Input,
  Select,
  Modal,
  Skeleton,
} from "@/components/ui";
import type { Department, Student } from "@/types";

const PAGE_SIZE = 8;

function StudentsContent() {
  const searchParams = useSearchParams();
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";

  const [students, setStudents] = useState<any[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "name" | "roll">("newest");
  const [page, setPage] = useState(1);

  const [viewStudent, setViewStudent] = useState<any | null>(null);
  const [editStudent, setEditStudent] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleteMode, setDeleteMode] = useState<
    "deactivate" | "purge_biometrics" | "permanent"
  >("deactivate");
  const [deleting, setDeleting] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [studentsRes, deptsRes] = await Promise.all([
        apiFetch<Student[]>("/api/students"),
        apiFetch<Department[]>("/api/departments"),
      ]);
      if (studentsRes.ok && Array.isArray(studentsRes.data.data)) {
        setStudents(studentsRes.data.data);
      } else {
        toast.error(studentsRes.data.error || "Failed to load students");
      }
      if (deptsRes.ok && Array.isArray(deptsRes.data.data)) {
        setDepartments(deptsRes.data.data);
      }
    } catch {
      toast.error("Network error loading students");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = students.filter((s) => {
      const name = (s.display_name || "").toLowerCase();
      const roll = (s.roll_number || "").toLowerCase();
      const reg = (s.registration_number || "").toLowerCase();
      const matchesSearch = !q || name.includes(q) || roll.includes(q) || reg.includes(q);
      const matchesDept =
        !departmentFilter ||
        s.department_id === departmentFilter ||
        s.departments?.code === departmentFilter;
      const matchesYear = !yearFilter || String(s.year) === yearFilter;
      return matchesSearch && matchesDept && matchesYear;
    });

    if (sortBy === "name") {
      return [...list].sort((a, b) =>
        (a.display_name || "").localeCompare(b.display_name || "")
      );
    }
    if (sortBy === "roll") {
      return [...list].sort((a, b) =>
        (a.roll_number || "").localeCompare(b.roll_number || "")
      );
    }
    return list;
  }, [students, searchQuery, departmentFilter, yearFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedStudents = filteredStudents.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  useEffect(() => {
    setPage(1);
  }, [searchQuery, departmentFilter, yearFilter, sortBy]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const handleExportCSV = () => {
    if (filteredStudents.length === 0) {
      toast.info("No student records to export");
      return;
    }
    const now = new Date();
    const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    downloadCSV(
      filteredStudents.map((s) => ({
        Name: s.display_name,
        RollNumber: s.roll_number,
        RegistrationNumber: s.registration_number || "-",
        Email: s.display_email || "-",
        Department: s.departments?.name || "N/A",
        Year: s.year,
        Semester: s.semester,
        Section: s.section,
        FaceEnrolled: s.face_registered ? "Yes" : "No",
        Status: s.enrollment_status || "active",
        RegisteredAt: formatDate(s.created_at),
      })),
      `students-directory-${localDate}`
    );
    toast.success("Students CSV downloaded");
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiFetch(
        `/api/students?id=${encodeURIComponent(deleteTarget.id)}&mode=${deleteMode}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        toast.error(res.data.error || "Action failed");
        return;
      }
      toast.success(res.data.message || "Student record updated");
      setDeleteTarget(null);
      await fetchData();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update student record");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">Students</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Manage enrolled students, academic details, and biometric templates ({filteredStudents.length})
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" size="sm" onClick={fetchData}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCSV}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Link href="/students/register">
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Register Student
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2">
            <Input
              placeholder="Search name, roll no, or registration no..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              icon={<Search className="h-4 w-4" />}
            />
          </div>
          <Select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="Filter by department"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} — {d.name}
              </option>
            ))}
          </Select>
          <Select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filter by year"
          >
            <option value="">All Years</option>
            <option value="1">Year 1</option>
            <option value="2">Year 2</option>
            <option value="3">Year 3</option>
            <option value="4">Year 4</option>
          </Select>
          <Select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            aria-label="Sort students"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="name">Sort: Name (A-Z)</option>
            <option value="roll">Sort: Roll Number</option>
          </Select>
        </div>
      </Card>

      {/* Student Directory Table */}
      <Card className="p-0 overflow-hidden">
        {pagedStudents.length === 0 ? (
          <EmptyState
            icon={<Users className="h-8 w-8" />}
            title="No matching students found"
            description="Register a new student or adjust your search and filter criteria."
            action={
              <Link href="/students/register">
                <Button size="sm">
                  <Plus className="h-4 w-4" />
                  Register Student
                </Button>
              </Link>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-180">
                <thead className="bg-navy-900 border-b border-slate-800">
                  <tr>
                    <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                      Student
                    </th>
                    <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                      Roll / Reg No
                    </th>
                    <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                      Department
                    </th>
                    <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                      Status
                    </th>
                    <th className="px-5 py-3.5 text-left text-xs font-semibold text-[#94A3B8] uppercase">
                      Registered
                    </th>
                    <th className="px-5 py-3.5 text-right text-xs font-semibold text-[#94A3B8] uppercase">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {pagedStudents.map((student) => (
                    <tr
                      key={student.id}
                      className="hover:bg-white/2 transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <Avatar
                            src={student.display_photo}
                            name={student.display_name}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F8FAFC] truncate">
                              {student.display_name}
                            </p>
                            <p className="text-xs text-[#94A3B8] truncate">
                              {student.display_email || "No email linked"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-mono text-xs sm:text-sm text-slate-200">
                          {student.roll_number}
                        </p>
                        {student.registration_number && (
                          <p className="font-mono text-[11px] text-slate-400">
                            {student.registration_number}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs sm:text-sm text-slate-300">
                        <p>{student.departments?.name || "Unassigned"}</p>
                        <p className="text-xs text-slate-500">
                          Yr {student.year} • Sem {student.semester} • Sec {student.section}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant={student.face_registered ? "success" : "warning"}>
                            {student.face_registered ? "Face Enrolled" : "Face Pending"}
                          </Badge>
                          {student.enrollment_status === "inactive" && (
                            <Badge variant="error">Inactive</Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#94A3B8]">
                        {formatDate(student.created_at)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label="View student details"
                            onClick={() => setViewStudent(student)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label="Edit student"
                            onClick={() => setEditStudent(student)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label="Delete or purge student data"
                            onClick={() => {
                              setDeleteMode("deactivate");
                              setDeleteTarget(student);
                            }}
                          >
                            <Trash2 className="h-4 w-4 text-red-400" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="px-5 py-3.5 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#94A3B8]">
              <span>
                Showing {(currentPage - 1) * PAGE_SIZE + 1}–
                {Math.min(currentPage * PAGE_SIZE, filteredStudents.length)} of{" "}
                {filteredStudents.length}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={currentPage <= 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </Button>
                <span>
                  Page {currentPage} of {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* View Student Modal */}
      <Modal
        open={Boolean(viewStudent)}
        onClose={() => setViewStudent(null)}
        title={viewStudent?.display_name || "Student Details"}
        subtitle={`Roll Number: ${viewStudent?.roll_number || ""}`}
      >
        {viewStudent && (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <Avatar
                src={viewStudent.display_photo}
                name={viewStudent.display_name}
                size="lg"
              />
              <div>
                <p className="text-base font-semibold text-white">
                  {viewStudent.display_name}
                </p>
                <p className="text-xs text-[#94A3B8]">
                  {viewStudent.display_email || "No email"}
                </p>
                <div className="mt-1.5 flex gap-2">
                  <Badge variant={viewStudent.face_registered ? "success" : "warning"}>
                    {viewStudent.face_registered ? "Face Enrolled" : "Face Pending"}
                  </Badge>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-navy-900 border border-slate-800">
                <p className="text-[#94A3B8]">Roll Number</p>
                <p className="text-white font-mono mt-0.5">{viewStudent.roll_number}</p>
              </div>
              <div className="p-3 rounded-xl bg-navy-900 border border-slate-800">
                <p className="text-[#94A3B8]">Registration No</p>
                <p className="text-white font-mono mt-0.5">
                  {viewStudent.registration_number || "N/A"}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-navy-900 border border-slate-800">
                <p className="text-[#94A3B8]">Department / Branch</p>
                <p className="text-white mt-0.5">
                  {viewStudent.departments?.name || "N/A"}
                  {viewStudent.branch ? ` (${viewStudent.branch})` : ""}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-navy-900 border border-slate-800">
                <p className="text-[#94A3B8]">Year / Sem / Section</p>
                <p className="text-white mt-0.5">
                  Yr {viewStudent.year} • Sem {viewStudent.semester} • Sec{" "}
                  {viewStudent.section}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Link href={`/students/register?studentId=${viewStudent.id}`}>
                <Button size="sm" variant="secondary">
                  <ScanFace className="h-4 w-4" />
                  {viewStudent.face_registered ? "Re-enroll Face" : "Enroll Face"}
                </Button>
              </Link>
              <Button size="sm" onClick={() => setViewStudent(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Student Modal */}
      {editStudent && (
        <EditStudentModal
          student={editStudent}
          departments={departments}
          onClose={() => setEditStudent(null)}
          onSaved={() => {
            setEditStudent(null);
            fetchData();
          }}
        />
      )}

      {/* Retention-aware Deletion Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Retention & Deletion Options"
        subtitle={
          deleteTarget
            ? `${deleteTarget.display_name} (${deleteTarget.roll_number})`
            : ""
        }
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-[#94A3B8]">
            Choose how to handle this student&apos;s biometric face templates and attendance
            history. Unrelated records are never affected.
          </p>

          <div className="space-y-2.5">
            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-navy-900 border border-slate-800 cursor-pointer">
              <input
                type="radio"
                name="deleteMode"
                checked={deleteMode === "deactivate"}
                onChange={() => setDeleteMode("deactivate")}
                className="mt-1 accent-cyan-400"
              />
              <div className="text-xs sm:text-sm">
                <p className="font-semibold text-white">
                  Deactivate & Purge Biometric Data (Recommended)
                </p>
                <p className="text-[#94A3B8] text-xs mt-0.5">
                  Deletes stored face descriptors and marks enrollment inactive while preserving
                  historical attendance audit records.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-navy-900 border border-slate-800 cursor-pointer">
              <input
                type="radio"
                name="deleteMode"
                checked={deleteMode === "purge_biometrics"}
                onChange={() => setDeleteMode("purge_biometrics")}
                className="mt-1 accent-cyan-400"
              />
              <div className="text-xs sm:text-sm">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <ShieldOff className="h-3.5 w-3.5 text-amber-400" />
                  Purge Face Samples Only
                </p>
                <p className="text-[#94A3B8] text-xs mt-0.5">
                  Keeps student active for manual attendance and removes all stored facial
                  descriptors.
                </p>
              </div>
            </label>

            {isAdmin && (
              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-red-500/5 border border-red-500/25 cursor-pointer">
                <input
                  type="radio"
                  name="deleteMode"
                  checked={deleteMode === "permanent"}
                  onChange={() => setDeleteMode("permanent")}
                  className="mt-1 accent-red-500"
                />
                <div className="text-xs sm:text-sm">
                  <p className="font-semibold text-red-300">
                    Permanently Delete Student Record (Admin Only)
                  </p>
                  <p className="text-red-300/70 text-xs mt-0.5">
                    Irreversibly deletes this student along with their own face samples and
                    attendance entries.
                  </p>
                </div>
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant={deleteMode === "permanent" ? "danger" : "primary"}
              onClick={handleConfirmDelete}
              loading={deleting}
            >
              Confirm Action
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function EditStudentModal({
  student,
  departments,
  onClose,
  onSaved,
}: {
  student: any;
  departments: Department[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    fullName: student.display_name || "",
    rollNumber: student.roll_number || "",
    registrationNumber: student.registration_number || "",
    email: student.display_email || "",
    phone: student.display_phone || "",
    departmentId: student.department_id || "",
    branch: student.branch || "",
    year: student.year || 1,
    semester: student.semester || 1,
    section: student.section || "A",
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.rollNumber.trim()) {
      toast.error("Full Name and Roll Number are required.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch("/api/students", {
        method: "PUT",
        body: JSON.stringify({
          id: student.id,
          ...form,
          fullName: form.fullName.trim(),
          rollNumber: form.rollNumber.trim(),
          registrationNumber: form.registrationNumber.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          branch: form.branch.trim(),
          section: form.section.trim() || "A",
        }),
      });
      if (!res.ok) {
        toast.error(res.data.error || "Failed to update student");
        return;
      }
      toast.success("Student updated successfully");
      onSaved();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update student");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Edit Student" maxWidth="lg">
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Input
            label="Full Name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            required
          />
          <Input
            label="Roll Number"
            value={form.rollNumber}
            onChange={(e) => setForm({ ...form, rollNumber: e.target.value })}
            required
          />
          <Input
            label="Registration Number"
            value={form.registrationNumber}
            onChange={(e) =>
              setForm({ ...form, registrationNumber: e.target.value })
            }
          />
          <Input
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Select
            label="Department"
            value={form.departmentId}
            onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
          >
            <option value="">Select Department</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.code})
              </option>
            ))}
          </Select>
          <Input
            label="Branch"
            value={form.branch}
            onChange={(e) => setForm({ ...form, branch: e.target.value })}
          />
          <Input
            label="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <div className="grid grid-cols-3 gap-2">
            <Select
              label="Year"
              value={form.year}
              onChange={(e) => setForm({ ...form, year: Number(e.target.value) })}
            >
              {[1, 2, 3, 4].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
            <Select
              label="Sem"
              value={form.semester}
              onChange={(e) =>
                setForm({ ...form, semester: Number(e.target.value) })
              }
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            <Input
              label="Section"
              value={form.section}
              onChange={(e) => setForm({ ...form, section: e.target.value })}
              required
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Save Changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function StudentsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <StudentsContent />
    </Suspense>
  );
}
