"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api-client";
import {
  Button,
  Card,
  Input,
  Avatar,
  Badge,
  Skeleton,
} from "@/components/ui";
import { Camera, Save, Lock } from "lucide-react";
import { toast } from "sonner";

export default function ProfilePage() {
  const { profile, loading, refreshProfile, updatePassword } = useAuth();
  const [formData, setFormData] = useState({ fullName: "", email: "", phone: "" });
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    if (profile) {
      setFormData({
        fullName: profile.full_name || "",
        email: profile.email || "",
        phone: profile.phone || "",
      });
      setAvatarPreview(profile.avatar_url || null);
    }
  }, [profile]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      return;
    }

    try {
      const rawUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = rawUrl;
      });

      // Resize cleanly to <= 256px square JPEG for fast DB storage
      const canvas = document.createElement("canvas");
      const size = 256;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(img, 0, 0, size, size);
      setAvatarPreview(canvas.toDataURL("image/jpeg", 0.8));
      toast.info("Photo staged. Click Save Changes to persist.");
    } catch {
      toast.error("Unable to process selected image.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          fullName: formData.fullName,
          phone: formData.phone,
          avatarUrl: avatarPreview,
        }),
      });
      if (!res.ok) {
        toast.error(res.data.error || "Failed to update profile");
        return;
      }
      await refreshProfile();
      toast.success("Profile saved to Supabase!");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }
    setSavingPw(true);
    try {
      const { error } = await updatePassword(newPassword);
      if (error) {
        toast.error(error.message || "Failed to update password");
        return;
      }
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated");
    } finally {
      setSavingPw(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-4xl">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">My Profile</h1>
        <p className="text-sm text-[#94A3B8] mt-1">
          Manage your account profile, avatar, and security password
        </p>
      </div>

      <Card>
        <div className="flex flex-col md:flex-row gap-8">
          <div className="flex flex-col items-center gap-3">
            <div className="relative">
              <Avatar
                src={avatarPreview}
                name={formData.fullName || "User"}
                size="lg"
                className="w-28 h-28 text-2xl"
              />
              <label className="absolute bottom-0 right-0 p-2 rounded-full bg-blue-600 text-white hover:bg-blue-500 cursor-pointer shadow-lg">
                <Camera className="h-4 w-4" />
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarChange}
                  className="hidden"
                />
              </label>
            </div>
            <div className="text-center">
              <p className="font-semibold text-white">{profile?.full_name}</p>
              <Badge variant="violet" className="capitalize mt-1">
                {profile?.role || "student"}
              </Badge>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex-1 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                label="Full Name"
                value={formData.fullName}
                onChange={(e) =>
                  setFormData({ ...formData, fullName: e.target.value })
                }
                required
              />
              <Input label="Email" type="email" value={formData.email} disabled />
              <Input
                label="Phone"
                value={formData.phone}
                onChange={(e) =>
                  setFormData({ ...formData, phone: e.target.value })
                }
                placeholder="Optional phone number"
              />
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1.5">
                  Account Role
                </label>
                <div className="h-11 px-3.5 rounded-xl bg-[#0D1426] border border-slate-800 flex items-center text-sm text-slate-300 capitalize">
                  {profile?.role}
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" />
                Save Changes
              </Button>
            </div>
          </form>
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold text-white">Change Password</h2>
        <form onSubmit={handlePasswordUpdate} className="grid sm:grid-cols-2 gap-4">
          <Input
            label="New Password"
            type="password"
            placeholder="Min 8 characters"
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
            <Button type="submit" variant="secondary" loading={savingPw}>
              <Lock className="h-4 w-4" />
              Update Password
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
