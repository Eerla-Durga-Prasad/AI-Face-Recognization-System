"use client";

import { Suspense, useState, useRef, useEffect, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Camera,
  CameraOff,
  Upload,
  CheckCircle2,
  AlertTriangle,
  UserPlus,
  Trash2,
  ArrowLeft,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { useFaceRecognition } from "@/hooks/useFaceRecognition";
import {
  Button,
  Card,
  Input,
  Select,
  Badge,
  Skeleton,
} from "@/components/ui";
import type { ClassGroup, Department } from "@/types";

interface CapturedSample {
  descriptor: number[];
  qualityScore: number;
  previewUrl: string;
}

function RegisterStudentContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const existingStudentId = searchParams.get("studentId");

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isMountedRef = useRef(true);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [form, setForm] = useState({
    fullName: "",
    rollNumber: "",
    registrationNumber: "",
    email: "",
    departmentId: "",
    classId: "",
    branch: "",
    year: 1,
    semester: 1,
    section: "A",
    phone: "",
  });
  const [biometricConsent, setBiometricConsent] = useState(false);
  const [samples, setSamples] = useState<CapturedSample[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [faceStatusMsg, setFaceStatusMsg] = useState<string | null>(null);

  const {
    isModelLoaded,
    loading: modelLoading,
    error: modelError,
    reloadModels,
    analyzeFace,
  } = useFaceRecognition();

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsStreaming(false);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    apiFetch<Department[]>("/api/departments")
      .then((res) => {
        if (res.ok && Array.isArray(res.data.data)) {
          setDepartments(res.data.data);
        }
      })
      .catch(() => {
        // ignore transient department load failure
      });

    apiFetch<ClassGroup[]>("/api/classes")
      .then((res) => {
        if (res.ok && Array.isArray(res.data.data)) {
          setClasses(res.data.data);
        }
      })
      .catch(() => {
        // ignore transient class load failure
      });

    if (existingStudentId) {
      apiFetch<any>(`/api/students?id=${encodeURIComponent(existingStudentId)}`)
        .then((res) => {
          if (res.ok && res.data.data) {
            const s = res.data.data;
            setForm({
              fullName: s.display_name || "",
              rollNumber: s.roll_number || "",
              registrationNumber: s.registration_number || "",
              email: s.display_email || "",
              departmentId: s.department_id || "",
              classId: s.class_id || "",
              branch: s.branch || "",
              year: s.year || 1,
              semester: s.semester || 1,
              section: s.section || "A",
              phone: s.display_phone || "",
            });
          } else {
            toast.error(res.data.error || "Failed to load student details.");
          }
        })
        .catch(() => {
          toast.error("Failed to load student details.");
        });
    }
  }, [existingStudentId]);

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Camera capture requires HTTPS or localhost.");
      return;
    }

    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
      if (!isMountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          toast.warning("Camera disconnected.");
          stopCamera();
        };
      }
      setIsStreaming(true);
      setFaceStatusMsg("Camera active. Look directly at the camera to capture face samples.");
    } catch {
      toast.error("Could not access webcam. Check permissions or use photo upload.");
    }
  };

  const captureFromVideo = async () => {
    if (!videoRef.current || !isStreaming) return;
    if (!videoRef.current.videoWidth || !videoRef.current.videoHeight) {
      toast.info("Camera feed is still initializing. Please wait a moment.");
      return;
    }
    if (!isModelLoaded) {
      toast.error("AI models are not ready yet.");
      return;
    }
    if (samples.length >= 3) {
      toast.info("Maximum 3 samples reached. Remove one to recapture.");
      return;
    }

    setCapturing(true);
    try {
      const result = await analyzeFace(videoRef.current);
      if (result.status !== "ok" || !result.descriptor) {
        setFaceStatusMsg(result.message || "Could not validate face.");
        toast.warning(result.message || "No suitable face detected.");
        return;
      }

      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 240;
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(videoRef.current, 0, 0, 320, 240);
      const previewUrl = canvas.toDataURL("image/jpeg", 0.75);

      const nextCount = samples.length + 1;
      setSamples((prev) => [
        ...prev,
        {
          descriptor: Array.from(result.descriptor!),
          qualityScore: result.qualityScore ?? 0.9,
          previewUrl,
        },
      ]);
      setFaceStatusMsg(
        `Sample ${nextCount} captured (quality ${(
          (result.qualityScore ?? 0.9) * 100
        ).toFixed(0)}%).`
      );
      toast.success("Face sample captured!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to capture face sample.");
    } finally {
      setCapturing(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (samples.length >= 3) {
      toast.info("Maximum 3 samples reached. Remove one before uploading another.");
      e.target.value = "";
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image file (JPG, PNG, WebP).");
      e.target.value = "";
      return;
    }
    if (!isModelLoaded) {
      toast.error("AI models are still loading.");
      e.target.value = "";
      return;
    }

    setCapturing(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = dataUrl;
      });

      const result = await analyzeFace(img);
      if (result.status !== "ok" || !result.descriptor) {
        setFaceStatusMsg(result.message || "Uploaded image did not pass face validation.");
        toast.error(result.message || "No clear single face detected in image.");
        return;
      }

      // Downscale preview for safe DB persistence
      const canvas = document.createElement("canvas");
      canvas.width = 280;
      canvas.height = Math.round((img.height / img.width) * 280) || 210;
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
      const compactPreview = canvas.toDataURL("image/jpeg", 0.75);

      setSamples((prev) => [
        ...prev.slice(0, 2),
        {
          descriptor: Array.from(result.descriptor!),
          qualityScore: result.qualityScore ?? 0.9,
          previewUrl: compactPreview,
        },
      ]);
      toast.success("Face descriptor extracted from uploaded photo!");
      setFaceStatusMsg("Uploaded photo validated and face descriptor extracted.");
    } catch {
      toast.error("Could not process uploaded photo.");
    } finally {
      setCapturing(false);
      e.target.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!existingStudentId && (!form.fullName.trim() || !form.rollNumber.trim())) {
      toast.error("Student Full Name and Roll Number are required.");
      return;
    }
    if (samples.length > 0 && !biometricConsent) {
      toast.error("Please confirm student biometric enrollment consent first.");
      return;
    }

    setSubmitting(true);
    try {
      if (existingStudentId) {
        if (samples.length === 0) {
          toast.error("Capture or upload at least one face sample to enroll.");
          return;
        }
        const res = await apiFetch("/api/register-face", {
          method: "POST",
          body: JSON.stringify({
            studentId: existingStudentId,
            descriptors: samples.map((s) => s.descriptor),
            qualityScores: samples.map((s) => s.qualityScore),
            photoUrl: samples[0]?.previewUrl || null,
            biometricConsent,
            deviceInfo: navigator.userAgent.slice(0, 80),
          }),
        });
        if (!res.ok) {
          toast.error(res.data.error || "Face enrollment failed.");
          return;
        }
        toast.success("Face templates enrolled successfully!");
        stopCamera();
        router.push("/students");
        return;
      }

      const res = await apiFetch("/api/students", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          fullName: form.fullName.trim(),
          rollNumber: form.rollNumber.trim(),
          registrationNumber: form.registrationNumber.trim(),
          email: form.email.trim(),
          branch: form.branch.trim(),
          phone: form.phone.trim(),
          section: form.section.trim() || "A",
          photoUrl: samples[0]?.previewUrl || null,
          biometricConsent,
          faceDescriptors: samples.map((s) => s.descriptor),
          qualityScores: samples.map((s) => s.qualityScore),
          deviceInfo: navigator.userAgent.slice(0, 80),
        }),
      });

      if (!res.ok) {
        toast.error(res.data.error || "Failed to register student.");
        return;
      }

      toast.success(
        samples.length > 0
          ? "Student registered and face samples enrolled!"
          : "Student registered successfully!"
      );
      stopCamera();
      router.push("/students");
    } catch (err: any) {
      toast.error(err?.message || "Failed to submit student registration.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link
            href="/students"
            className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Students
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
            {existingStudentId ? "Enroll Student Face Samples" : "Register New Student"}
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Save student academic details and capture verified 128-d face descriptors
          </p>
        </div>
        <Badge variant={isModelLoaded ? "success" : modelError ? "error" : "info"}>
          {modelLoading
            ? "Loading AI Models..."
            : modelError
            ? "Model Load Failed"
            : "Face Recognition Models Ready"}
        </Badge>
      </div>

      {modelError && (
        <Card className="p-4 border-red-500/30 bg-red-500/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-red-200">
            <AlertTriangle className="h-5 w-5 text-red-400 shrink-0" />
            <span>{modelError}</span>
          </div>
          <Button size="sm" variant="secondary" onClick={reloadModels}>
            Retry Models
          </Button>
        </Card>
      )}

      <form onSubmit={handleSubmit} className="grid lg:grid-cols-12 gap-6">
        {/* Student Details Form */}
        <Card className="lg:col-span-7 space-y-5">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800">
            <UserPlus className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-semibold text-[#F8FAFC]">
              Academic & Contact Details
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Student Full Name"
              placeholder="e.g., Priya Sharma"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              disabled={Boolean(existingStudentId)}
              required={!existingStudentId}
            />
            <Input
              label="Roll Number"
              placeholder="e.g., 24CSE014"
              value={form.rollNumber}
              onChange={(e) => setForm({ ...form, rollNumber: e.target.value })}
              disabled={Boolean(existingStudentId)}
              required={!existingStudentId}
            />
            <Input
              label="Registration Number"
              placeholder="e.g., REG-2026-014"
              value={form.registrationNumber}
              onChange={(e) =>
                setForm({ ...form, registrationNumber: e.target.value })
              }
              disabled={Boolean(existingStudentId)}
            />
            <Input
              label="Email Address"
              type="email"
              placeholder="student@college.edu"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              disabled={Boolean(existingStudentId)}
            />
            <Select
              label="Department"
              value={form.departmentId}
              onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
              disabled={Boolean(existingStudentId)}
            >
              <option value="">Select Department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </Select>
            <Select
              label="Assigned Class"
              value={form.classId}
              onChange={(e) => setForm({ ...form, classId: e.target.value })}
              disabled={Boolean(existingStudentId)}
            >
              <option value="">Auto / Default Class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — Sec {c.section}
                </option>
              ))}
            </Select>
            <Input
              label="Branch / Specialization"
              placeholder="e.g., Artificial Intelligence"
              value={form.branch}
              onChange={(e) => setForm({ ...form, branch: e.target.value })}
              disabled={Boolean(existingStudentId)}
            />
            <Input
              label="Phone Number"
              type="tel"
              placeholder="Optional contact number"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              disabled={Boolean(existingStudentId)}
            />
            <div className="grid grid-cols-3 gap-2">
              <Select
                label="Year"
                value={form.year}
                onChange={(e) => setForm({ ...form, year: Number(e.target.value) })}
                disabled={Boolean(existingStudentId)}
              >
                {[1, 2, 3, 4].map((y) => (
                  <option key={y} value={y}>
                    Yr {y}
                  </option>
                ))}
              </Select>
              <Select
                label="Semester"
                value={form.semester}
                onChange={(e) =>
                  setForm({ ...form, semester: Number(e.target.value) })
                }
                disabled={Boolean(existingStudentId)}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                  <option key={s} value={s}>
                    Sem {s}
                  </option>
                ))}
              </Select>
              <Input
                label="Section"
                value={form.section}
                onChange={(e) => setForm({ ...form, section: e.target.value })}
                disabled={Boolean(existingStudentId)}
                required
              />
            </div>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl bg-navy-900 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={biometricConsent}
              onChange={(e) => setBiometricConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-cyan-500"
            />
            <span className="text-xs text-[#94A3B8] leading-relaxed">
              <strong className="text-[#F8FAFC]">Biometric Enrollment Consent:</strong>{" "}
              The student has been informed and consents to capturing numerical facial descriptors
              for attendance identification. Descriptors can be purged at any time.
            </span>
          </label>

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Link href="/students">
              <Button variant="outline">Cancel</Button>
            </Link>
            <Button type="submit" loading={submitting}>
              <ShieldCheck className="h-4 w-4" />
              {existingStudentId ? "Save Enrolled Face Samples" : "Save Student"}
            </Button>
          </div>
        </Card>

        {/* Face Capture & Upload Column */}
        <Card className="lg:col-span-5 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-violet-400" />
              <h2 className="text-lg font-semibold text-[#F8FAFC]">
                Face Sample Capture
              </h2>
            </div>
            <Badge variant={samples.length > 0 ? "success" : "default"}>
              {samples.length} / 3 Samples
            </Badge>
          </div>

          <div className="relative aspect-video rounded-2xl bg-navy-950 border border-slate-800 overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${isStreaming ? "opacity-100" : "opacity-0"}`}
            />
            {!isStreaming && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 p-4 text-center">
                <Camera className="h-10 w-10 mb-2" />
                <p className="text-xs">
                  Start webcam to capture live samples or upload a clear front-facing photo below
                </p>
              </div>
            )}
          </div>

          {faceStatusMsg && (
            <p className="text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 rounded-xl px-3 py-2">
              {faceStatusMsg}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5">
            {!isStreaming ? (
              <Button
                type="button"
                variant="secondary"
                onClick={startCamera}
                className="flex-1"
              >
                <Camera className="h-4 w-4" />
                Open Camera
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  onClick={captureFromVideo}
                  loading={capturing}
                  disabled={!isModelLoaded || samples.length >= 3}
                  className="flex-1"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Capture Sample
                </Button>
                <Button type="button" variant="danger" onClick={stopCamera}>
                  <CameraOff className="h-4 w-4" />
                </Button>
              </>
            )}

            <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-navy-700 border border-slate-700/80 text-sm font-medium text-white hover:bg-navy-700/80 cursor-pointer">
              <Upload className="h-4 w-4" />
              Upload Photo
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
                disabled={!isModelLoaded || capturing}
              />
            </label>
          </div>

          {/* Captured Previews */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#94A3B8]">
              Captured Validated Samples ({samples.length})
            </p>
            {samples.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700 p-4 text-center text-xs text-slate-500">
                No samples captured yet. Capture 1–3 clear angles for reliable recognition.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5">
                {samples.map((sample, idx) => (
                  <div
                    key={idx}
                    className="relative rounded-xl overflow-hidden border border-emerald-500/40 bg-navy-900"
                  >
                    <img
                      src={sample.previewUrl}
                      alt={`Sample ${idx + 1}`}
                      className="w-full h-20 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSamples((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Remove sample ${idx + 1}`}
                      className="absolute top-1 right-1 p-1 rounded-lg bg-black/70 text-red-300 hover:text-red-200 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <div className="px-1.5 py-0.5 text-[10px] text-emerald-300 text-center">
                      Score {(sample.qualityScore * 100).toFixed(0)}%
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </form>
    </div>
  );
}

export default function RegisterStudentPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-96 w-full" />
        </div>
      }
    >
      <RegisterStudentContent />
    </Suspense>
  );
}
