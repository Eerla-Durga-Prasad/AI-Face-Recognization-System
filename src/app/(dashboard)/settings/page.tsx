"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Building2,
  ShieldCheck,
  Camera,
  KeyRound,
  Bell,
  Users,
  Save,
  LogOut,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/context/AuthContext";
import {
  Button,
  Card,
  Input,
  Select,
  Badge,
  Skeleton,
} from "@/components/ui";
import type { Profile, UserRole } from "@/types";

export default function SettingsPage() {
  const { profile, signOut, updatePassword } = useAuth();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const isAdmin = profile?.role === "admin";

  const [mounted, setMounted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);

  const [config, setConfig] = useState({
    systemName: "FaceTrack AI",
    recognitionDistanceThreshold: 0.52,
    confidenceThreshold: 70,
    allowLateMark: true,
    lateThresholdMinutes: 15,
    notificationsEnabled: true,
    cameraPreferences: {
      facingMode: "user" as "user" | "environment",
      resolution: "640x480",
    },
  });

  const [users, setUsers] = useState<Profile[]>([]);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/settings");
      if (res.ok && res.data.data) {
        const fetched = res.data.data;
        setConfig((prev) => ({
          ...prev,
          ...fetched,
          cameraPreferences: {
            ...prev.cameraPreferences,
            ...(fetched.cameraPreferences || {}),
          },
        }));
      } else if (!res.ok) {
        toast.error(res.data.error || "Failed to load system settings");
      }
      if (isAdmin) {
        const usersRes = await apiFetch<Profile[]>("/api/users");
        if (usersRes.ok && Array.isArray(usersRes.data.data)) {
          setUsers(usersRes.data.data);
        }
      }
    } catch {
      toast.error("Failed to load settings");
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      toast.success("Theme preference applied");
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch("/api/settings", {
        method: "PUT",
        body: JSON.stringify(config),
      });
      if (!res.ok) {
        toast.error(res.data.error || "Failed to save settings");
        return;
      }
      toast.success("System settings saved to Supabase");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }
    setUpdatingPassword(true);
    try {
      const { error } = await updatePassword(newPassword);
      if (error) {
        toast.error(error.message || "Failed to update password.");
        return;
      }
      toast.success("Password updated successfully!");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: any) {
      toast.error(err?.message || "Failed to update password.");
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleRoleChange = async (userId: string, nextRole: UserRole) => {
    setUpdatingRoleId(userId);
    try {
      const res = await apiFetch("/api/users", {
        method: "PATCH",
        body: JSON.stringify({ userId, role: nextRole }),
      });
      if (!res.ok) {
        toast.error(res.data.error || "Failed to update user role");
        return;
      }
      toast.success("User role updated");
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: nextRole } : u))
      );
    } catch (err: any) {
      toast.error(err?.message || "Failed to update user role");
    } finally {
      setUpdatingRoleId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-4xl">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">Settings</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Configure profile, security, camera preferences, and face recognition thresholds
          </p>
        </div>
        <Link href="/profile">
          <Button variant="secondary" size="sm">
            Edit Profile & Photo
          </Button>
        </Link>
      </div>

      {/* System & Scanner Settings */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Building2 className="h-5 w-5 text-cyan-400" />
              <h2 className="text-lg font-semibold text-white">
                System & Appearance
              </h2>
            </div>
            {!isAdmin && <Badge variant="info">Read-only (Admin managed)</Badge>}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Institution / System Name"
              value={config.systemName}
              onChange={(e) => setConfig({ ...config, systemName: e.target.value })}
              disabled={!isAdmin}
            />
            <Select
              label="Interface Theme"
              value={mounted ? theme || "dark" : "dark"}
              onChange={(e) => setTheme(e.target.value)}
            >
              <option value="dark">Dark Navy (Approved Default)</option>
              <option value="light">Light Mode</option>
            </Select>
          </div>
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-violet-400" />
            <h2 className="text-lg font-semibold text-white">
              Camera & Recognition Thresholds
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Select
              label="Default Camera Facing"
              value={config.cameraPreferences.facingMode}
              onChange={(e) =>
                setConfig({
                  ...config,
                  cameraPreferences: {
                    ...config.cameraPreferences,
                    facingMode: e.target.value as "user" | "environment",
                  },
                })
              }
              disabled={!isAdmin}
            >
              <option value="user">Front / User Camera</option>
              <option value="environment">Rear / Environment Camera</option>
            </Select>
            <Input
              label="Late Arrival Cutoff (minutes)"
              type="number"
              min={1}
              max={120}
              value={config.lateThresholdMinutes}
              onChange={(e) =>
                setConfig({
                  ...config,
                  lateThresholdMinutes: Number(e.target.value) || 15,
                })
              }
              disabled={!isAdmin}
            />
          </div>

          <div>
            <div className="flex justify-between text-xs sm:text-sm mb-1.5">
              <span className="text-slate-300 font-medium">
                Recognition Distance Threshold
              </span>
              <span className="font-mono text-cyan-400">
                {config.recognitionDistanceThreshold.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.35}
              max={0.65}
              step={0.01}
              value={config.recognitionDistanceThreshold}
              onChange={(e) =>
                setConfig({
                  ...config,
                  recognitionDistanceThreshold: Number(e.target.value),
                })
              }
              disabled={!isAdmin}
              className="w-full accent-cyan-400"
            />
            <p className="text-xs text-[#94A3B8] mt-1">
              Controls strictness in Live Face Scanner (0.48–0.55 recommended).
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-center justify-between p-3.5 rounded-xl bg-navy-900 border border-slate-800 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-white">Allow Late Status</p>
                <p className="text-xs text-[#94A3B8]">Permit late attendance entries</p>
              </div>
              <input
                type="checkbox"
                checked={config.allowLateMark}
                onChange={(e) =>
                  setConfig({ ...config, allowLateMark: e.target.checked })
                }
                disabled={!isAdmin}
                className="h-4 w-4 accent-cyan-400"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-navy-900 border border-slate-800 cursor-pointer">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-amber-400" />
                <div>
                  <p className="text-sm font-medium text-white">Notifications</p>
                  <p className="text-xs text-[#94A3B8]">Attendance alerts</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.notificationsEnabled}
                onChange={(e) =>
                  setConfig({ ...config, notificationsEnabled: e.target.checked })
                }
                disabled={!isAdmin}
                className="h-4 w-4 accent-cyan-400"
              />
            </label>
          </div>

          {isAdmin && (
            <div className="flex justify-end">
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" />
                Save System Settings
              </Button>
            </div>
          )}
        </Card>
      </form>

      {/* Password Management */}
      <Card className="space-y-4">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-5 w-5 text-emerald-400" />
          <h2 className="text-lg font-semibold text-white">Password Management</h2>
        </div>
        <form onSubmit={handlePasswordChange} className="grid sm:grid-cols-2 gap-4">
          <Input
            label="New Password"
            type="password"
            placeholder="Minimum 8 characters"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
          <Input
            label="Confirm New Password"
            type="password"
            placeholder="Confirm password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" variant="secondary" loading={updatingPassword}>
              <Lock className="h-4 w-4" />
              Update Password
            </Button>
          </div>
        </form>
      </Card>

      {/* Admin User Role Management */}
      {isAdmin && (
        <Card className="space-y-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-blue-400" />
            <h2 className="text-lg font-semibold text-white">
              Role & Access Management ({users.length})
            </h2>
          </div>
          <div className="space-y-2.5 max-h-72 overflow-y-auto">
            {users.map((u) => (
              <div
                key={u.id}
                className="p-3 rounded-xl bg-navy-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {u.full_name}
                  </p>
                  <p className="text-xs text-[#94A3B8] truncate">{u.email}</p>
                </div>
                <select
                  value={u.role}
                  disabled={u.id === profile?.id || updatingRoleId === u.id}
                  onChange={(e) =>
                    handleRoleChange(u.id, e.target.value as UserRole)
                  }
                  aria-label={`Role for ${u.full_name}`}
                  className="h-9 px-3 rounded-xl bg-navy-800 border border-slate-700 text-xs text-white capitalize"
                >
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Privacy & Logout */}
      <Card className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
            Biometric Privacy & Session Control
          </div>
          <p className="text-xs text-[#94A3B8]">
            Review our{" "}
            <Link href="/privacy" className="text-cyan-400 underline">
              Privacy Policy
            </Link>{" "}
            for data retention and biometric removal details.
          </p>
        </div>
        <Button
          variant="danger"
          size="sm"
          onClick={async () => {
            await signOut();
            router.replace("/login");
          }}
        >
          <LogOut className="h-4 w-4" />
          Logout
        </Button>
      </Card>
    </div>
  );
}
