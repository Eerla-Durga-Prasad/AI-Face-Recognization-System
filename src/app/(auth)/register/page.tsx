"use client";

import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Input } from "@/components/ui";
import { BrandLogo } from "@/components/BrandLogo";
import {
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

export default function RegisterPage() {
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const { signUp } = useAuth();
  const router = useRouter();

  const validate = (): string | null => {
    if (formData.fullName.trim().length < 2) {
      return "Full name must be at least 2 characters.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      return "Please enter a valid email address.";
    }
    if (formData.password.length < 8) {
      return "Password must be at least 8 characters long.";
    }
    if (!/[A-Za-z]/.test(formData.password) || !/[0-9]/.test(formData.password)) {
      return "Password must contain at least one letter and one number.";
    }
    if (formData.password !== formData.confirmPassword) {
      return "Passwords do not match.";
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    try {
      const { data, error: signUpErr } = await signUp(
        formData.email,
        formData.password,
        { full_name: formData.fullName }
      );

      if (signUpErr) {
        let msg = signUpErr.message || "Failed to create account.";
        if (signUpErr.status === 500) {
          msg =
            "Database error creating profile. Ensure the Supabase auth trigger is configured.";
        }
        setError(msg);
        return;
      }

      if (data?.user && !data?.session) {
        setSuccessMessage(
          `Account created for ${formData.email.trim()}. Please check your email inbox and click the verification link before signing in.`
        );
        toast.success("Account created! Verify your email to continue.");
      } else {
        toast.success("Welcome to FaceTrack AI!");
        router.replace("/dashboard");
        router.refresh();
      }
    } catch (err: any) {
      setError(err?.message || "An unexpected error occurred during registration.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#070B18] p-4 py-10 relative overflow-hidden">
      <div
        className="pointer-events-none absolute top-1/4 right-1/4 w-80 h-80 bg-[#8B5CF6]/15 rounded-full blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-1/4 left-1/4 w-80 h-80 bg-[#06B6D4]/15 rounded-full blur-3xl"
        aria-hidden="true"
      />

      <div className="w-full max-w-md relative z-10">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-6">
            <BrandLogo />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
            Create your account
          </h1>
          <p className="text-sm text-[#94A3B8] mt-2">
            Register to access FaceTrack AI attendance portal
          </p>
        </div>

        <div className="glass-card rounded-2xl p-6 sm:p-8 shadow-2xl">
          {successMessage ? (
            <div className="text-center py-4 space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-8 w-8 text-emerald-400" />
              </div>
              <h2 className="text-xl font-bold text-[#F8FAFC]">Verify Your Email</h2>
              <p className="text-sm text-[#94A3B8] leading-relaxed">{successMessage}</p>
              <Link href="/login" className="block pt-2">
                <Button className="w-full">Proceed to Sign In</Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {error && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 text-red-400 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <Input
                label="Full Name"
                type="text"
                placeholder="John Doe"
                value={formData.fullName}
                onChange={(e) =>
                  setFormData({ ...formData, fullName: e.target.value })
                }
                icon={<User className="h-4 w-4" />}
                autoComplete="name"
                required
              />

              <Input
                label="Email Address"
                type="email"
                placeholder="you@institution.edu"
                value={formData.email}
                onChange={(e) =>
                  setFormData({ ...formData, email: e.target.value })
                }
                icon={<Mail className="h-4 w-4" />}
                autoComplete="email"
                required
              />

              <Input
                label="Password"
                type={showPassword ? "text" : "password"}
                placeholder="Min 8 chars (letters & numbers)"
                value={formData.password}
                onChange={(e) =>
                  setFormData({ ...formData, password: e.target.value })
                }
                icon={<Lock className="h-4 w-4" />}
                autoComplete="new-password"
                required
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                }
              />

              <Input
                label="Confirm Password"
                type={showConfirm ? "text" : "password"}
                placeholder="Re-enter your password"
                value={formData.confirmPassword}
                onChange={(e) =>
                  setFormData({ ...formData, confirmPassword: e.target.value })
                }
                icon={<Lock className="h-4 w-4" />}
                autoComplete="new-password"
                required
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    aria-label={showConfirm ? "Hide password" : "Show password"}
                    className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {showConfirm ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                }
              />

              <div className="p-3 rounded-xl bg-[#0D1426] border border-slate-800 flex items-start gap-2.5 text-xs text-[#94A3B8]">
                <ShieldCheck className="h-4 w-4 text-cyan-400 flex-shrink-0 mt-0.5" />
                <span>
                  New accounts start with standard Student access. Faculty and Admin permissions are
                  assigned by an Administrator.
                </span>
              </div>

              <Button type="submit" size="lg" className="w-full" loading={loading}>
                Create Account
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-slate-800 text-center space-y-2">
            <p className="text-sm text-[#94A3B8]">
              Already have an account?{" "}
              <Link
                href="/login"
                className="text-cyan-400 hover:text-cyan-300 font-medium transition-colors"
              >
                Sign in
              </Link>
            </p>
            <p>
              <Link
                href="/"
                className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
              >
                ← Back to Home
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
