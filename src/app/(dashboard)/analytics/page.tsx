"use client";

import { useState, useEffect, useCallback } from "react";
import {
  TrendingUp,
  Activity,
  Calendar,
  Award,
  RefreshCw,
  BarChart3,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  Card,
  StatCard,
  Button,
  Input,
  Select,
  Skeleton,
  EmptyState,
  Badge,
} from "@/components/ui";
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
import type { Department } from "@/types";

const STATUS_COLORS = ["#10B981", "#F59E0B", "#EF4444", "#06B6D4"];

function toLocalISODate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function AnalyticsPage() {
  const { profile } = useAuth();
  const isStaff = profile?.role !== "student";

  const today = toLocalISODate(new Date());
  const startDt = new Date();
  startDt.setDate(startDt.getDate() - 29);
  const defaultStart = toLocalISODate(startDt);

  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(today);
  const [departmentId, setDepartmentId] = useState("");
  const [departments, setDepartments] = useState<Department[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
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
      const params = new URLSearchParams({ startDate, endDate });
      if (departmentId) params.set("departmentId", departmentId);
      const res = await apiFetch<any>(`/api/analytics?${params.toString()}`);
      if (!res.ok) {
        setError(res.data.error || "Failed to load analytics");
        toast.error(res.data.error || "Failed to load analytics");
        return;
      }
      setAnalytics(res.data.data);
    } catch (err: any) {
      const msg = err?.message || "Failed to load analytics";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, departmentId]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  useEffect(() => {
    if (isStaff) {
      apiFetch<Department[]>("/api/departments").then((r) => {
        if (r.ok && Array.isArray(r.data.data)) setDepartments(r.data.data);
      });
    }
  }, [isStaff]);

  const summary = analytics?.summary || {
    totalRecords: 0,
    presentCount: 0,
    absentCount: 0,
    lateCount: 0,
    excusedCount: 0,
    avgAttendancePercentage: 0,
    peakHour: "N/A",
    topDepartment: "N/A",
  };

  const pieData = [
    { name: "Present", value: summary.presentCount },
    { name: "Late", value: summary.lateCount },
    { name: "Absent", value: summary.absentCount },
    { name: "Excused", value: summary.excusedCount },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
            Attendance Analytics
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Database-backed insights across daily, weekly, monthly, and department metrics
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={loadAnalytics}>
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input
            label="From Date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <Input
            label="To Date"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
          {isStaff && (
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
          )}
        </div>
      </Card>

      {loading ? (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <div className="grid lg:grid-cols-2 gap-6">
            <Skeleton className="h-72" />
            <Skeleton className="h-72" />
          </div>
        </div>
      ) : error ? (
        <Card className="p-8 text-center space-y-3">
          <p className="text-sm text-red-300">{error}</p>
          <Button size="sm" variant="secondary" onClick={loadAnalytics}>
            Retry
          </Button>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Attendance Percentage"
              value={`${summary.avgAttendancePercentage}%`}
              subtitle="Present + Late over total records"
              icon={<TrendingUp className="h-5 w-5" />}
              color="purple"
            />
            <StatCard
              title="Peak Check-In Hour"
              value={summary.peakHour}
              subtitle="Highest recorded volume"
              icon={<Activity className="h-5 w-5" />}
              color="cyan"
            />
            <StatCard
              title="Total Records"
              value={summary.totalRecords}
              subtitle={`${summary.presentCount} present, ${summary.absentCount} absent`}
              icon={<Calendar className="h-5 w-5" />}
              color="blue"
            />
            <StatCard
              title="Top Department"
              value={summary.topDepartment}
              subtitle="Highest attendance rate"
              icon={<Award className="h-5 w-5" />}
              color="green"
            />
          </div>

          {summary.totalRecords === 0 ? (
            <Card>
              <EmptyState
                icon={<BarChart3 className="h-8 w-8" />}
                title="No attendance records in selected date range"
                description="Mark attendance via Live Face Scanner or Manual Entry to populate daily, weekly, and monthly analytics."
              />
            </Card>
          ) : (
            <div className="grid lg:grid-cols-2 gap-6">
              {/* Daily Trend */}
              <Card>
                <h2 className="text-base sm:text-lg font-semibold text-white mb-4">
                  Daily Attendance Trend
                </h2>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={analytics.daily}>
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
                        fillOpacity={0.25}
                      />
                      <Area
                        type="monotone"
                        dataKey="late"
                        name="Late"
                        stroke="#F59E0B"
                        fill="#F59E0B"
                        fillOpacity={0.2}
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
              </Card>

              {/* Weekly Comparison */}
              <Card>
                <h2 className="text-base sm:text-lg font-semibold text-white mb-4">
                  Weekly Present vs Absent
                </h2>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.weekly}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                      <XAxis dataKey="week" tick={{ fill: "#94A3B8", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#94A3B8", fontSize: 11 }} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0D1426",
                          borderColor: "rgba(148,163,184,0.2)",
                          borderRadius: "12px",
                          color: "#F8FAFC",
                        }}
                      />
                      <Bar dataKey="present" name="Present" fill="#2563EB" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="absent" name="Absent" fill="#EF4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Monthly Trend */}
              <Card>
                <h2 className="text-base sm:text-lg font-semibold text-white mb-4">
                  Monthly Attendance %
                </h2>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.monthly}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                      <XAxis dataKey="month" tick={{ fill: "#94A3B8", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#94A3B8", fontSize: 11 }} domain={[0, 100]} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0D1426",
                          borderColor: "rgba(148,163,184,0.2)",
                          borderRadius: "12px",
                          color: "#F8FAFC",
                        }}
                      />
                      <Bar
                        dataKey="percentage"
                        name="Attendance %"
                        fill="#8B5CF6"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* Present vs Absent Pie + Hourly */}
              <Card className="grid sm:grid-cols-2 gap-4 items-center">
                <div>
                  <h2 className="text-base font-semibold text-white mb-2">
                    Status Breakdown
                  </h2>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={45}
                          outerRadius={72}
                        >
                          {pieData.map((d, i) => (
                            <Cell
                              key={d.name}
                              fill={STATUS_COLORS[i % STATUS_COLORS.length]}
                            />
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
                </div>

                <div>
                  <h2 className="text-base font-semibold text-white mb-2">
                    Peak Check-In Hours
                  </h2>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.hourly}>
                        <XAxis dataKey="time" tick={{ fill: "#94A3B8", fontSize: 10 }} />
                        <YAxis tick={{ fill: "#94A3B8", fontSize: 10 }} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#0D1426",
                            borderColor: "rgba(148,163,184,0.2)",
                            borderRadius: "12px",
                            color: "#F8FAFC",
                          }}
                        />
                        <Bar dataKey="records" name="Scans" fill="#06B6D4" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </Card>
            </div>
          )}

          {/* Student Breakdown */}
          {analytics?.studentBreakdown && analytics.studentBreakdown.length > 0 && (
            <Card>
              <h2 className="text-base sm:text-lg font-semibold text-white mb-4">
                Student Attendance Percentages
              </h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {analytics.studentBreakdown.map((st: any) => (
                  <div
                    key={st.id}
                    className="p-3.5 rounded-xl bg-navy-900 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {st.name}
                      </p>
                      <p className="text-xs text-[#94A3B8]">
                        {st.rollNumber} • {st.present}/{st.total} sessions
                      </p>
                    </div>
                    <Badge
                      variant={
                        st.percentage >= 85
                          ? "success"
                          : st.percentage >= 75
                          ? "warning"
                          : "error"
                      }
                    >
                      {st.percentage}%
                    </Badge>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
