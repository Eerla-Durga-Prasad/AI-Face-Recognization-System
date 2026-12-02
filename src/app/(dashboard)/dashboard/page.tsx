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
} from "lucide-react";
import { formatDate, getGreeting } from "@/lib/utils";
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
          {role !== "student" && (
            <Link href="/face-recognition">
              <Button size="sm">
                <ScanFace className="h-4 w-4" />
                Start Live Attendance
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {role !== "student" ? (
          <>
            <StatCard
              title="Total Registered Students"
              value={data?.totalStudents ?? 0}
              subtitle={`${data?.enrolledFaces ?? 0} face templates enrolled`}
              icon={<Users className="h-5 w-5" />}
              color="blue"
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
          </>
        ) : (
          <>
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
              subtitle={`${data?.late ?? 0} late`}
              icon={<UserCheck className="h-5 w-5" />}
              color="green"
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
              value={data?.systemStatus?.faceRegistered ? "Registered" : "Pending"}
              subtitle="Face verification status"
              icon={<ShieldCheck className="h-5 w-5" />}
              color="cyan"
            />
          </>
        )}
      </div>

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
                className="p-4 rounded-xl bg-[#0D1426] border border-slate-800 hover:border-cyan-500/40 transition-all flex items-center gap-3.5 group"
              >
                <div className="p-2.5 rounded-xl bg-cyan-500/15 text-cyan-400">
                  <ScanFace className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-cyan-300 transition-colors">
                    Start Live Attendance
                  </p>
                  <p className="text-xs text-[#94A3B8]">Open facial scanner</p>
                </div>
              </Link>

              <Link
                href="/students/register"
                className="p-4 rounded-xl bg-[#0D1426] border border-slate-800 hover:border-blue-500/40 transition-all flex items-center gap-3.5 group"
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
            </>
          ) : (
            <Link
              href="/profile"
              className="p-4 rounded-xl bg-[#0D1426] border border-slate-800 hover:border-cyan-500/40 transition-all flex items-center gap-3.5"
            >
              <div className="p-2.5 rounded-xl bg-cyan-500/15 text-cyan-400">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#F8FAFC]">My Profile</p>
                <p className="text-xs text-[#94A3B8]">Update account info</p>
              </div>
            </Link>
          )}

          <Link
            href="/attendance"
            className="p-4 rounded-xl bg-[#0D1426] border border-slate-800 hover:border-emerald-500/40 transition-all flex items-center gap-3.5 group"
          >
            <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#F8FAFC] group-hover:text-emerald-300 transition-colors">
                View Attendance
              </p>
              <p className="text-xs text-[#94A3B8]">Filter logs & history</p>
            </div>
          </Link>

          <Link
            href="/reports"
            className="p-4 rounded-xl bg-[#0D1426] border border-slate-800 hover:border-violet-500/40 transition-all flex items-center gap-3.5 group"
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
        </div>
      </Card>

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
          <div className="rounded-xl bg-[#0D1426] border border-slate-800 p-3.5 space-y-2">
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
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0D1426] border border-slate-800/80"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F8FAFC] truncate">
                      {log.students?.profiles?.full_name ||
                        log.subjects?.name ||
                        `Roll ${log.students?.roll_number || "-"}`}
                    </p>
                    <p className="text-xs text-[#94A3B8] truncate">
                      {log.date} • {log.time}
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
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#0D1426] border border-slate-800/80 text-xs"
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
                <div className="flex justify-between p-3 rounded-xl bg-[#0D1426] border border-slate-800">
                  <span className="text-[#94A3B8]">Roll Number</span>
                  <span className="font-mono text-white">
                    {data.studentRecord.roll_number}
                  </span>
                </div>
                <div className="flex justify-between p-3 rounded-xl bg-[#0D1426] border border-slate-800">
                  <span className="text-[#94A3B8]">Department</span>
                  <span className="text-white">
                    {data.studentRecord.departments?.name || "N/A"}
                  </span>
                </div>
                <div className="flex justify-between p-3 rounded-xl bg-[#0D1426] border border-slate-800">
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
