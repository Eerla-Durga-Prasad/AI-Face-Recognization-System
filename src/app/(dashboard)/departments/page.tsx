"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Plus,
  Building2,
  Edit,
  Trash2,
  BookOpen,
  Layers,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  Button,
  Card,
  Badge,
  Input,
  Select,
  Modal,
  ConfirmDialog,
  EmptyState,
  Skeleton,
} from "@/components/ui";
import type { Department, Subject, ClassGroup, Profile } from "@/types";

export default function DepartmentsPage() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";

  const [departments, setDepartments] = useState<Department[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [teachers, setTeachers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"departments" | "subjects" | "classes">(
    "departments"
  );

  const [deptModal, setDeptModal] = useState<{
    open: boolean;
    editing: Department | null;
  }>({ open: false, editing: null });
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [deleteDept, setDeleteDept] = useState<Department | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, sRes, cRes] = await Promise.all([
        apiFetch<Department[]>("/api/departments"),
        apiFetch<Subject[]>("/api/subjects"),
        apiFetch<ClassGroup[]>("/api/classes"),
      ]);
      if (dRes.ok && Array.isArray(dRes.data.data)) setDepartments(dRes.data.data);
      if (sRes.ok && Array.isArray(sRes.data.data)) setSubjects(sRes.data.data);
      if (cRes.ok && Array.isArray(cRes.data.data)) setClasses(cRes.data.data);
      if (isAdmin) {
        const uRes = await apiFetch<Profile[]>("/api/users");
        if (uRes.ok && Array.isArray(uRes.data.data)) {
          setTeachers(
            uRes.data.data.filter((u) => u.role === "teacher" || u.role === "admin")
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleDeleteDept = async () => {
    if (!deleteDept) return;
    setDeleting(true);
    try {
      const res = await apiFetch(
        `/api/departments?id=${encodeURIComponent(deleteDept.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        toast.error(res.data.error || "Failed to delete department");
        return;
      }
      toast.success("Department deleted");
      setDeleteDept(null);
      loadAll();
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
            Academic Structure
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Manage departments, subjects, and class sections in Supabase
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={loadAll}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          {isAdmin && activeTab === "departments" && (
            <Button
              size="sm"
              onClick={() => setDeptModal({ open: true, editing: null })}
            >
              <Plus className="h-4 w-4" />
              Add Department
            </Button>
          )}
          {activeTab === "subjects" && (
            <Button size="sm" onClick={() => setSubjectModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Subject
            </Button>
          )}
          {isAdmin && activeTab === "classes" && (
            <Button size="sm" onClick={() => setClassModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Class
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {[
          { id: "departments", label: `Departments (${departments.length})`, icon: Building2 },
          { id: "subjects", label: `Subjects (${subjects.length})`, icon: BookOpen },
          { id: "classes", label: `Classes (${classes.length})`, icon: Layers },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
              activeTab === tab.id
                ? "bg-blue-600/20 text-cyan-300 border border-cyan-500/30"
                : "text-[#94A3B8] hover:text-white hover:bg-white/5"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "departments" && (
        departments.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Building2 className="h-8 w-8" />}
              title="No departments found"
              description="Create your first academic department to organize classes and students."
            />
          </Card>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {departments.map((dept) => (
              <Card key={dept.id} className="flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between mb-3">
                    <div className="w-11 h-11 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center text-cyan-400">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <Badge variant="violet">{dept.code}</Badge>
                  </div>
                  <h3 className="text-lg font-semibold text-[#F8FAFC]">{dept.name}</h3>
                  <p className="text-xs text-[#94A3B8] mt-1">
                    HOD: {dept.head_of_department || "Not assigned"}
                  </p>
                </div>

                {isAdmin && (
                  <div className="flex items-center justify-end gap-1 pt-2 border-t border-slate-800/80">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Edit ${dept.name}`}
                      onClick={() => setDeptModal({ open: true, editing: dept })}
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete ${dept.name}`}
                      onClick={() => setDeleteDept(dept)}
                    >
                      <Trash2 className="h-4 w-4 text-red-400" />
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )
      )}

      {activeTab === "subjects" && (
        subjects.length === 0 ? (
          <Card>
            <EmptyState
              icon={<BookOpen className="h-8 w-8" />}
              title="No subjects configured"
              description="Add academic subjects for session-based attendance tracking."
            />
          </Card>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {subjects.map((sub) => (
              <Card key={sub.id} className="space-y-2">
                <div className="flex items-center justify-between">
                  <Badge variant="info">{sub.code}</Badge>
                  <span className="text-xs text-[#94A3B8]">{sub.credits} Credits</span>
                </div>
                <h3 className="text-base font-semibold text-white">{sub.name}</h3>
                <p className="text-xs text-[#94A3B8]">
                  Dept: {sub.departments?.name || "General"}
                </p>
              </Card>
            ))}
          </div>
        )
      )}

      {activeTab === "classes" && (
        classes.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Layers className="h-8 w-8" />}
              title="No classes configured"
              description="Add classes and sections to organize student groups."
            />
          </Card>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {classes.map((cls) => (
              <Card key={cls.id} className="space-y-2">
                <div className="flex items-center justify-between">
                  <Badge variant="success">Section {cls.section}</Badge>
                  <span className="text-xs text-[#94A3B8]">
                    Yr {cls.year} • Sem {cls.semester}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-white">{cls.name}</h3>
                <p className="text-xs text-[#94A3B8]">
                  Dept: {cls.departments?.name || "General"}
                </p>
                {(cls as any).profiles?.full_name && (
                  <p className="text-xs text-cyan-300">
                    Teacher: {(cls as any).profiles.full_name}
                  </p>
                )}
              </Card>
            ))}
          </div>
        )
      )}

      {deptModal.open && (
        <DepartmentFormModal
          editing={deptModal.editing}
          onClose={() => setDeptModal({ open: false, editing: null })}
          onSaved={() => {
            setDeptModal({ open: false, editing: null });
            loadAll();
          }}
        />
      )}

      {subjectModalOpen && (
        <SubjectFormModal
          departments={departments}
          onClose={() => setSubjectModalOpen(false)}
          onSaved={() => {
            setSubjectModalOpen(false);
            loadAll();
          }}
        />
      )}

      {classModalOpen && (
        <ClassFormModal
          departments={departments}
          teachers={teachers}
          onClose={() => setClassModalOpen(false)}
          onSaved={() => {
            setClassModalOpen(false);
            loadAll();
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteDept)}
        onClose={() => setDeleteDept(null)}
        onConfirm={handleDeleteDept}
        title="Delete Department"
        description={`Are you sure you want to delete "${deleteDept?.name}"? Associated subjects, classes, and student enrollments under this department may also be affected.`}
        confirmLabel="Delete Department"
        loading={deleting}
      />
    </div>
  );
}

function DepartmentFormModal({
  editing,
  onClose,
  onSaved,
}: {
  editing: Department | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(editing?.name || "");
  const [code, setCode] = useState(editing?.code || "");
  const [hod, setHod] = useState(editing?.head_of_department || "");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch("/api/departments", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({
          id: editing?.id,
          name,
          code,
          headOfDepartment: hod,
        }),
      });
      if (!res.ok) {
        toast.error(res.data.error || "Failed to save department");
        return;
      }
      toast.success(editing ? "Department updated" : "Department added");
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "Edit Department" : "Add Department"}
      maxWidth="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Department Name"
          placeholder="Computer Science"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Input
          label="Department Code"
          placeholder="CSE"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          required
        />
        <Input
          label="Head of Department"
          placeholder="Dr. ..."
          value={hod}
          onChange={(e) => setHod(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function SubjectFormModal({
  departments,
  onClose,
  onSaved,
}: {
  departments: Department[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [credits, setCredits] = useState(3);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch("/api/subjects", {
        method: "POST",
        body: JSON.stringify({ name, code, departmentId: departmentId || null, credits }),
      });
      if (!res.ok) {
        toast.error(res.data.error || "Failed to add subject");
        return;
      }
      toast.success("Subject added");
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Add Subject" maxWidth="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Subject Name"
          placeholder="Data Structures"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Input
          label="Subject Code"
          placeholder="CS301"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          required
        />
        <Select
          label="Department"
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
        >
          <option value="">General</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
        <Input
          label="Credits"
          type="number"
          min={1}
          max={10}
          value={credits}
          onChange={(e) => setCredits(Number(e.target.value))}
          required
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Add Subject
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ClassFormModal({
  departments,
  teachers,
  onClose,
  onSaved,
}: {
  departments: Department[];
  teachers: Profile[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [section, setSection] = useState("A");
  const [year, setYear] = useState(1);
  const [semester, setSemester] = useState(1);
  const [departmentId, setDepartmentId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch("/api/classes", {
        method: "POST",
        body: JSON.stringify({
          name,
          section,
          year,
          semester,
          departmentId: departmentId || null,
          teacherId: teacherId || null,
        }),
      });
      if (!res.ok) {
        toast.error(res.data.error || "Failed to add class");
        return;
      }
      toast.success("Class created");
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Add Class" maxWidth="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Class Name"
          placeholder="B.Tech CSE 2nd Year"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <Select
          label="Department"
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
        >
          <option value="">Select Department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
        <Select
          label="Assigned Teacher"
          value={teacherId}
          onChange={(e) => setTeacherId(e.target.value)}
        >
          <option value="">Default / Self</option>
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.full_name} ({t.role})
            </option>
          ))}
        </Select>
        <div className="grid grid-cols-3 gap-2">
          <Select
            label="Year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {[1, 2, 3, 4].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
          <Select
            label="Sem"
            value={semester}
            onChange={(e) => setSemester(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Input
            label="Section"
            value={section}
            onChange={(e) => setSection(e.target.value)}
            required
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Add Class
          </Button>
        </div>
      </form>
    </Modal>
  );
}
