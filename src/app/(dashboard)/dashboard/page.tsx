"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import { apiFetch } from "@/lib/api-client";
import {
  Button,
  StatCard,
  Card,
  Badge,
  Skeleton,
  EmptyState,
} from "@/components/ui";
import {
  Users,
  UserCheck,
  UserX,
  TrendingUp,
  ScanFace,
  UserPlus,
  CalendarCheck,
  FileText,
  RefreshCw,
  Clock,
  Activity,
  Database,
  ShieldCheck,
  AlertCircle,
  CalendarDays,
  Building2,
  Layers,
  GraduationCap,
  Settings,
  ClipboardCheck,
} from "lucide-react";
import { formatDate, getGreeting } from "@/lib/utils";
import StudentFaceEnrollment from "@/components/StudentFaceEnrollment";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

const PIE_COLORS = ["#10B981", "#F59E0B", "#EF4444", "#06B6D4"];

export default function DashboardPage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<any>("/api/dashboard");
      if (!res.ok) {
        setError(res.data.error || "Unable to fetch dashboard metrics.");
        return;
      }
      setData(res.data.data);
    } catch (err: any) {
      setError(err?.message || "Failed to connect to dashboard service.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Realtime subscription to attendance table updates
  useEffect(() => {
    const channel = supabase
      .channel("dashboard-attendance-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance" },
        () => {
          loadDashboard();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadDashboard]);

  const role = profile?.role || "student";
  const firstName = profile?.full_name?.split(" ")[0] || "User";
  const greeting = getGreeting();

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-10 w-32" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <div className="grid lg:grid-cols-2 gap-6">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center mx-auto text-red-400">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-semibold text-white">Dashboard Error</h2>
        <p className="text-sm text-[#94A3B8] max-w-md mx-auto">{error}</p>
        <Button onClick={loadDashboard} variant="secondary">
          <RefreshCw className="h-4 w-4" />
          Retry
        </Button>
      </Card>
    );
  }

  const pieData = [
    { name: "Present", value: data?.present || 0 },
    { name: "Late", value: data?.late || 0 },
    { name: "Absent", value: data?.absent || 0 },
    { name: "Excused", value: data?.excused || 0 },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
            {greeting}, {firstName}
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            {role === "student"
              ? "Personal attendance summary and session history"
              : "Real-time campus attendance overview and biometric status"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" size="sm" onClick={loadDashboard}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          {role !== "student" ? (
            <Link href="/face-recognition">
              <Button size="sm">
                <ScanFace className="h-4 w-4" />
                Start Live Attendance
              </Button>
            </Link>
          ) : (
            <a href="#face-enrollment">
              <Button size="sm">
                <ScanFace className="h-4 w-4" />
                {data?.systemStatus?.faceRegistered ? "Manage Face Status" : "Enroll Face"}
              </Button>
            </a>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      {role !== "student" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            <StatCard
              title="Total Students"
              value={data?.totalStudents ?? 0}
              subtitle={`${data?.enrolledFaces ?? 0} face templates enrolled`}
              icon={<Users className="h-5 w-5" />}
              color="blue"
            />
            <StatCard
              title="Active Sessions"
              value={data?.activeSessions ?? 0}
              subtitle="Live attendance sessions"
              icon={<Activity className="h-5 w-5" />}
              color="cyan"
            />
            <StatCard
              title="Present Today"
              value={data?.present ?? 0}
              subtitle={`${data?.late ?? 0} late check-in(s)`}
              icon={<UserCheck className="h-5 w-5" />}
              color="green"
            />
            <StatCard
              title="Absent Today"
              value={data?.absent ?? 0}
              subtitle="Not marked present today"
              icon={<UserX className="h-5 w-5" />}
              color="red"
            />
            <StatCard
              title="Attendance Percentage"
              value={`${data?.attendancePercentage ?? 0}%`}
              subtitle="Today's effective presence"
              icon={<TrendingUp className="h-5 w-5" />}
              color="purple"
            />
          </div>

          {role === "admin" && data?.adminCounts && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatCard
                title="Total Teachers"
                value={data.adminCounts.totalTeachers ?? 0}
                subtitle="Authorized faculty accounts"
                icon={<GraduationCap className="h-5 w-5" />}
                color="cyan"
              />
              <StatCard
                title="Total Departments"
                value={data.adminCounts.totalDepartments ?? 0}
                subtitle="Academic departments"
                icon={<Building2 className="h-5 w-5" />}
                color="blue"
              />
              <StatCard
                title="Total Classes"
                value={data.adminCounts.totalClasses ?? 0}
                subtitle="Configured sections & cohorts"
                icon={<Layers className="h-5 w-5" />}
                color="purple"
              />
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          <StatCard
            title="Attendance Percentage"
            value={`${data?.attendancePercentage ?? 0}%`}
            subtitle="Across recorded sessions"
            icon={<TrendingUp className="h-5 w-5" />}
            color="purple"
          />
          <StatCard
            title="Sessions Present"
            value={data?.present ?? 0}
            subtitle="On-time check-ins"
            icon={<UserCheck className="h-5 w-5" />}
            color="green"
          />
          <StatCard
            title="Late Sessions"
            value={data?.late ?? 0}
            subtitle="Marked late"
            icon={<Clock className="h-5 w-5" />}
            color="cyan"
          />
          <StatCard
            title="Sessions Absent"
            value={data?.absent ?? 0}
            subtitle={`${data?.excused ?? 0} excused`}
            icon={<UserX className="h-5 w-5" />}
            color="red"
          />
          <StatCard
            title="Biometric Enrollment"
            value={data?.systemStatus?.faceRegistered ? "Enrolled" : "Pending"}
            subtitle={
              data?.biometrics?.biometricConsent
                ? `${data?.biometrics?.sampleCount ?? 0} sample(s) saved`
                : "Consent & camera setup"
            }
            icon={<ShieldCheck className="h-5 w-5" />}
            color="blue"
          />
        </div>
      )}

      {/* Quick Actions */}
      <Card>
        <h2 className="text-base sm:text-lg font-semibold text-[#F8FAFC] mb-4">
          Quick Actions
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {role !== "student" ? (
            <>
              <Link
                href="/face-recognition"
                className="p-4 rounded-xl bg-navy-900 border border-slate-800 hover:border-cyan-500/40 transition-all flex items-center gap-3.5 group"
              >
                <div className="p-2.5 rounded-xl bg-cyan-500/15 text-cyan-400">
                  <ScanFace className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-cyan-300 transition-colors">
                    Face Scanner & Sessions
                  </p>
                  <p className="text-xs text-[#94A3B8]">Start live class scan</p>
                </div>
              </Link>

              <Link
                href="/students/register"
                className="p-4 rounded-xl bg-navy-900 border border-slate-800 hover:border-blue-500/40 transition-all flex items-center gap-3.5 group"
              >
                <div className="p-2.5 rounded-xl bg-blue-500/15 text-blue-400">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-blue-300 transition-colors">
                    Register New Student
                  </p>
                  <p className="text-xs text-[#94A3B8]">Enroll profile & face</p>
                </div>
              </Link>

              <Link
                href="/attendance"
                className="p-4 rounded-xl bg-navy-900 border border-slate-800 hover:border-emerald-500/40 transition-all flex items-center gap-3.5 group"
              >
                <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400">
                  <ClipboardCheck className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-emerald-300 transition-colors">
                    Attendance & Manual Entry
                  </p>
                  <p className="text-xs text-[#94A3B8]">Logs & fallback marking</p>
                </div>
              </Link>

              {role === "admin" ? (
                <Link
                  href="/departments"
                  className="p-4 rounded-xl bg-navy-900 border border-slate-800 hover:border-violet-500/40 transition-all flex items-center gap-3.5 group"
                >
                  <div className="p-2.5 rounded-xl bg-violet-500/15 text-violet-400">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-violet-300 transition-colors">
                      Classes & Departments
                    </p>
                    <p className="text-xs text-[#94A3B8]">Manage cohorts & subjects</p>
                  </div>
                </Link>
              ) : (
                <Link
                  href="/reports"
                  className="p-4 rounded-xl bg-navy-900 border border-slate-800 hover:border-violet-500/40 transition-all flex items-center gap-3.5 group"
                >
                  <div className="p-2.5 rounded-xl bg-violet-500/15 text-violet-400">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-violet-300 transition-colors">
                      Generate Reports
                    </p>
                    <p className="text-xs text-[#94A3B8]">Export PDF / Excel</p>
                  </div>
                </Link>
              )}
            </>
          ) : (
            <>
              <a
                href="#face-enrollment"
                className="p-4 rounded-xl bg-navy-900 border border-slate-800 hover:border-cyan-500/40 transition-all flex items-center gap-3.5 group"
              >
                <div className="p-2.5 rounded-xl bg-cyan-500/15 text-cyan-400">
                  <ScanFace className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-cyan-300 transition-colors">
                    {data?.systemStatus?.faceRegistered ? "Face Enrollment Status" : "Enroll Face"}
                  </p>
                  <p className="text-xs text-[#94A3B8]">Biometric consent & samples</p>
                </div>
              </a>

              <Link
                href="/attendance"
                className="p-4 rounded-xl bg-navy-900 border border-slate-800 hover:border-emerald-500/40 transition-all flex items-center gap-3.5 group"
              >
                <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400">
                  <CalendarCheck className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-emerald-300 transition-colors">
                    Attendance History
                  </p>
                  <p className="text-xs text-[#94A3B8]">View all sessions</p>
                </div>
              </Link>

              <Link
                href="/reports"
                className="p-4 rounded-xl bg-navy-900 border border-slate-800 hover:border-violet-500/40 transition-all flex items-center gap-3.5 group"
              >
                <div className="p-2.5 rounded-xl bg-violet-500/15 text-violet-400">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-violet-300 transition-colors">
                    My Reports
                  </p>
                  <p className="text-xs text-[#94A3B8]">Download PDF / Excel</p>
                </div>
              </Link>

              <Link
                href="/profile"
                className="p-4 rounded-xl bg-navy-900 border border-slate-800 hover:border-blue-500/40 transition-all flex items-center gap-3.5 group"
              >
                <div className="p-2.5 rounded-xl bg-blue-500/15 text-blue-400">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-blue-300 transition-colors">
                    My Profile
                  </p>
                  <p className="text-xs text-[#94A3B8]">Update account details</p>
                </div>
              </Link>
            </>
          )}
        </div>

        {role === "admin" && (
          <div className="mt-4 pt-4 border-t border-slate-800/80 flex flex-wrap gap-2">
            <Link href="/settings">
              <Button size="sm" variant="secondary">
                <Settings className="h-3.5 w-3.5" />
                User Roles & System Settings
              </Button>
            </Link>
            <Link href="/students">
              <Button size="sm" variant="outline">
                <Users className="h-3.5 w-3.5" />
                Student Directory
              </Button>
            </Link>
            <Link href="/reports">
              <Button size="sm" variant="outline">
                <FileText className="h-3.5 w-3.5" />
                Reports
              </Button>
            </Link>
          </div>
        )}
      </Card>

      {/* Student Face Enrollment & Monthly Attendance Calendar */}
      {role === "student" && (
        <div className="space-y-6">
          <StudentFaceEnrollment onStatusChanged={loadDashboard} />
          <StudentAttendanceCalendar records={data?.attendanceCalendar || []} />
        </div>
      )}

      {/* Charts Row */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* 7-Day Trend */}
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-[#F8FAFC]">
                Weekly Attendance Trend
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Last 7 days from verified database records
              </p>
            </div>
            <Badge variant="info">7 Days</Badge>
          </div>

          {!data?.weeklyData || data.weeklyData.every((d: any) => d.present + d.absent + d.late === 0) ? (
            <EmptyState
              icon={<Activity className="h-8 w-8" />}
              title="No attendance data this week"
              description="Once attendance is recorded via the scanner or manual entry, the daily trend appears here."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.weeklyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis dataKey="label" tick={{ fill: "#94A3B8", fontSize: 11 }} />
                  <YAxis tick={{ fill: "#94A3B8", fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0D1426",
                      borderColor: "rgba(148,163,184,0.2)",
                      borderRadius: "12px",
                      color: "#F8FAFC",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="present"
                    name="Present"
                    stroke="#10B981"
                    fill="#10B981"
                    fillOpacity={0.22}
                  />
                  <Area
                    type="monotone"
                    dataKey="late"
                    name="Late"
                    stroke="#F59E0B"
                    fill="#F59E0B"
                    fillOpacity={0.22}
                  />
                  <Area
                    type="monotone"
                    dataKey="absent"
                    name="Absent"
                    stroke="#EF4444"
                    fill="#EF4444"
                    fillOpacity={0.2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        {/* Present vs Absent Distribution + System Status */}
        <Card className="flex flex-col justify-between space-y-5">
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-[#F8FAFC]">
              Today&apos;s Breakdown
            </h2>
            <p className="text-xs text-[#94A3B8]">Present vs Absent distribution</p>
          </div>

          {pieData.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#94A3B8]">
              No attendance marked today yet.
            </div>
          ) : (
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={68}
                    paddingAngle={3}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0D1426",
                      borderColor: "rgba(148,163,184,0.2)",
                      borderRadius: "12px",
                      color: "#F8FAFC",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Live System Status */}
          <div className="rounded-xl bg-navy-900 border border-slate-800 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8] inline-flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5 text-cyan-400" />
                Supabase DB
              </span>
              <Badge variant="success">Connected</Badge>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">Active Sessions</span>
              <span className="font-semibold text-[#F8FAFC]">
                {data?.activeSessions ?? 0}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">Access Role</span>
              <span className="capitalize font-semibold text-violet-300">{role}</span>
            </div>
          </div>
        </Card>
      </div>

      {/* Department Stats + Recent Activity */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Recent Attendance */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base sm:text-lg font-semibold text-[#F8FAFC] flex items-center gap-2">
              <Clock className="h-4 w-4 text-cyan-400" />
              Recent Attendance
            </h2>
            <Link
              href="/attendance"
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              View All →
            </Link>
          </div>

          {!data?.recentLogs || data.recentLogs.length === 0 ? (
            <EmptyState
              icon={<CalendarCheck className="h-7 w-7" />}
              title="No attendance records yet"
              description="Recorded attendance scans will appear here in real time."
            />
          ) : (
            <div className="space-y-2.5">
              {data.recentLogs.slice(0, 6).map((log: any) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-navy-900 border border-slate-800/80"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F8FAFC] truncate">
                      {log.students?.display_name ||
                        log.students?.profiles?.full_name ||
                        log.students?.full_name ||
                        (log.students?.roll_number
                          ? `Roll ${log.students.roll_number}`
                          : log.subjects?.name || "Student")}
                    </p>
                    <p className="text-xs text-[#94A3B8] truncate">
                      {formatDate(log.date)} • {log.time}
                      {log.subjects?.name ? ` • ${log.subjects.name}` : ""}
                    </p>
                  </div>
                  <Badge
                    variant={
                      log.status === "present"
                        ? "success"
                        : log.status === "late"
                        ? "warning"
                        : log.status === "absent"
                        ? "error"
                        : "info"
                    }
                    className="capitalize"
                  >
                    {log.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Department Chart or Recent Registrations */}
        {role !== "student" ? (
          <Card>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base sm:text-lg font-semibold text-[#F8FAFC]">
                Recent Registrations & Departments
              </h2>
              <Link
                href="/students"
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                Manage Students →
              </Link>
            </div>

            {data?.departmentStats && data.departmentStats.length > 0 && (
              <div className="h-44 w-full mb-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.departmentStats}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                    <XAxis dataKey="code" tick={{ fill: "#94A3B8", fontSize: 11 }} />
                    <YAxis tick={{ fill: "#94A3B8", fontSize: 11 }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0D1426",
                        borderColor: "rgba(148,163,184,0.2)",
                        borderRadius: "12px",
                        color: "#F8FAFC",
                      }}
                    />
                    <Bar dataKey="total" name="Enrolled" fill="#2563EB" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="present" name="Present Today" fill="#06B6D4" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="space-y-2">
              {!data?.recentRegistrations || data.recentRegistrations.length === 0 ? (
                <p className="text-xs text-[#94A3B8] text-center py-4">
                  No students registered yet.
                </p>
              ) : (
                data.recentRegistrations.slice(0, 4).map((s: any) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-navy-900 border border-slate-800/80 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate">{s.name}</p>
                      <p className="text-[#94A3B8]">
                        {s.roll_number} • {s.department} • {formatDate(s.created_at)}
                      </p>
                    </div>
                    <Badge variant={s.face_registered ? "success" : "warning"}>
                      {s.face_registered ? "Face Enrolled" : "Pending"}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </Card>
        ) : (
          <Card>
            <h2 className="text-base sm:text-lg font-semibold text-[#F8FAFC] mb-4">
              Student Enrollment Info
            </h2>
            {data?.studentRecord ? (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between p-3 rounded-xl bg-navy-900 border border-slate-800">
                  <span className="text-[#94A3B8]">Roll Number</span>
                  <span className="font-mono text-white">
                    {data.studentRecord.roll_number}
                  </span>
                </div>
                <div className="flex justify-between p-3 rounded-xl bg-navy-900 border border-slate-800">
                  <span className="text-[#94A3B8]">Department</span>
                  <span className="text-white">
                    {data.studentRecord.departments?.name || "N/A"}
                  </span>
                </div>
                <div className="flex justify-between p-3 rounded-xl bg-navy-900 border border-slate-800">
                  <span className="text-[#94A3B8]">Academic Cohort</span>
                  <span className="text-white">
                    Year {data.studentRecord.year} • Sem {data.studentRecord.semester} • Sec{" "}
                    {data.studentRecord.section}
                  </span>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<Users className="h-7 w-7" />}
                title="No linked student profile yet"
                description="Ask your department administrator or faculty to link your account email to your student roll record."
              />
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

function StudentAttendanceCalendar({
  records,
}: {
  records: Array<{ date: string; status: string; subject?: string }>;
}) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startWeekday = new Date(year, month, 1).getDay();
  const monthLabel = now.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const statusByDate = new Map<string, { status: string; subject?: string }>();
  for (const r of records) {
    if (r.date && !statusByDate.has(r.date)) {
      statusByDate.set(r.date, r);
    }
  }

  const cells: Array<{ day: number | null; dateStr?: string }> = [];
  for (let i = 0; i < startWeekday; i++) cells.push({ day: null });
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ day: d, dateStr });
  }

  const statusStyle = (status?: string) => {
    if (status === "present") return "bg-emerald-500/20 border-emerald-500/40 text-emerald-300";
    if (status === "late") return "bg-amber-500/20 border-amber-500/40 text-amber-300";
    if (status === "absent") return "bg-red-500/20 border-red-500/40 text-red-300";
    if (status === "excused") return "bg-cyan-500/20 border-cyan-500/40 text-cyan-300";
    return "bg-navy-900 border-slate-800/80 text-slate-400";
  };

  return (
    <Card className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-cyan-400" />
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-[#F8FAFC]">
              Attendance Calendar — {monthLabel}
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Daily status synced from your recorded Supabase attendance
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/40 border border-emerald-400" />
            Present
          </span>
          <span className="inline-flex items-center gap-1 text-amber-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/40 border border-amber-400" />
            Late
          </span>
          <span className="inline-flex items-center gap-1 text-red-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-500/40 border border-red-400" />
            Absent
          </span>
          <span className="inline-flex items-center gap-1 text-cyan-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500/40 border border-cyan-400" />
            Excused
          </span>
        </div>
      </div>

      {records.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-7 w-7" />}
          title="No attendance calendar entries yet"
          description="Your daily check-in statuses will populate here once your attendance is recorded."
        />
      ) : (
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((wd) => (
            <div
              key={wd}
              className="text-center text-[11px] font-semibold text-[#94A3B8] py-1"
            >
              {wd}
            </div>
          ))}
          {cells.map((cell, idx) => {
            if (!cell.day || !cell.dateStr) {
              return <div key={`empty-${idx}`} className="h-10 sm:h-11" />;
            }
            const entry = statusByDate.get(cell.dateStr);
            return (
              <div
                key={cell.dateStr}
                title={
                  entry
                    ? `${cell.dateStr}: ${entry.status} (${entry.subject || "Session"})`
                    : `${cell.dateStr}: No record`
                }
                className={`h-10 sm:h-11 rounded-xl border flex flex-col items-center justify-center text-xs font-medium ${statusStyle(
                  entry?.status
                )}`}
              >
                <span>{cell.day}</span>
                {entry && (
                  <span className="text-[9px] uppercase tracking-tighter leading-none">
                    {entry.status.slice(0, 3)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
