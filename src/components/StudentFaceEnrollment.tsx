"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
  Trash2,
  Sparkles,
  ScanFace,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { useFaceRecognition } from "@/hooks/useFaceRecognition";
import { formatDateTime } from "@/lib/utils";
import {
  Button,
  Card,
  Badge,
  ConfirmDialog,
  EmptyState,
} from "@/components/ui";

interface EnrollmentStatus {
  linked: boolean;
  student: {
    id: string;
    displayName: string;
    rollNumber: string;
    registrationNumber: string | null;
    departmentName: string;
    className: string;
    faceRegistered: boolean;
    biometricConsent: boolean;
    biometricConsentAt: string | null;
    faceUpdatedAt: string | null;
    enrollmentStatus: string;
    sampleCount: number;
  } | null;
}

interface CapturedSample {
  descriptor: number[];
  qualityScore: number;
  previewUrl: string;
}

export default function StudentFaceEnrollment({
  onStatusChanged,
}: {
  onStatusChanged?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const guideLoopRef = useRef<number | null>(null);
  const guidingRef = useRef(false);
  const isMountedRef = useRef(true);

  const [statusLoading, setStatusLoading] = useState(true);
  const [enrollment, setEnrollment] = useState<EnrollmentStatus | null>(null);
  const [showEnrollFlow, setShowEnrollFlow] = useState(false);

  const [consentChecked, setConsentChecked] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<
    "idle" | "initializing" | "active" | "denied" | "error"
  >("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [guidance, setGuidance] = useState<{
    tone: "info" | "ok" | "warning";
    text: string;
  }>({
    tone: "info",
    text: "Confirm biometric consent, then open your camera to capture 1–3 clear face samples.",
  });

  const [samples, setSamples] = useState<CapturedSample[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const {
    isModelLoaded,
    loading: modelLoading,
    error: modelError,
    reloadModels,
    analyzeFace,
  } = useFaceRecognition();

  const loadEnrollmentStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await apiFetch<EnrollmentStatus>("/api/register-face");
      if (res.ok) {
        // apiFetch envelope returns raw payload fields on res.data
        const payload = res.data as unknown as EnrollmentStatus & { data?: EnrollmentStatus };
        const resolved = payload.student !== undefined ? payload : payload.data || null;
        setEnrollment(resolved);
        if (resolved?.student?.biometricConsent) {
          setConsentChecked(true);
        }
      }
    } catch {
      // handled cleanly by fallback UI
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEnrollmentStatus();
  }, [loadEnrollmentStatus]);

  const stopCamera = useCallback(() => {
    if (guideLoopRef.current) {
      window.clearInterval(guideLoopRef.current);
      guideLoopRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    const canvas = overlayCanvasRef.current;
    if (canvas) {
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setCameraStatus("idle");
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  const drawGuideBox = (
    box: { x: number; y: number; width: number; height: number } | undefined,
    color: string
  ) => {
    const video = videoRef.current;
    const canvas = overlayCanvasRef.current;
    if (!video || !canvas) return;
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (!box) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(box.x, box.y, box.width, box.height);
  };

  const runLiveGuidanceCheck = useCallback(async () => {
    if (guidingRef.current || !videoRef.current || !isModelLoaded) return;
    guidingRef.current = true;
    try {
      const res = await analyzeFace(videoRef.current);
      if (!isMountedRef.current) return;
      if (res.status === "ok") {
        drawGuideBox(res.box, "#10B981");
        setGuidance({
          tone: "ok",
          text: `Face aligned (quality ${Math.round((res.qualityScore ?? 0.9) * 100)}%). Click Capture Sample.`,
        });
      } else if (res.status === "no_face") {
        drawGuideBox(undefined, "#94A3B8");
        setGuidance({
          tone: "warning",
          text: "No face detected. Center your face inside the camera frame.",
        });
      } else if (res.status === "multi_face" || res.status === "low_quality") {
        drawGuideBox(res.box, "#F59E0B");
        setGuidance({
          tone: "warning",
          text: res.message || "Adjust lighting and look straight at the camera.",
        });
      }
    } finally {
      guidingRef.current = false;
    }
  }, [analyzeFace, isModelLoaded]);

  const startCamera = async () => {
    if (!consentChecked) {
      toast.error("Please confirm biometric enrollment consent first.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus("error");
      setCameraError("Camera access requires HTTPS or localhost in your browser.");
      return;
    }

    stopCamera();
    setCameraStatus("initializing");
    setCameraError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });

      if (!isMountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          toast.warning("Camera disconnected.");
          stopCamera();
        };
      }

      setCameraStatus("active");
      setGuidance({
        tone: "info",
        text: "Detecting face position... Look straight at the camera.",
      });
      guideLoopRef.current = window.setInterval(runLiveGuidanceCheck, 900);
    } catch (err: any) {
      const name = err?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraStatus("denied");
        setCameraError("Camera permission denied. Enable camera access in browser settings.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setCameraStatus("error");
        setCameraError("No camera device found on this device.");
      } else {
        setCameraStatus("error");
        setCameraError(err?.message || "Unable to open device camera.");
      }
      toast.error("Could not start camera.");
    }
  };

  const captureSample = async () => {
    if (!consentChecked) {
      toast.error("Confirm biometric consent before capturing samples.");
      return;
    }
    if (!videoRef.current || cameraStatus !== "active") return;
    if (!videoRef.current.videoWidth || !videoRef.current.videoHeight) {
      toast.info("Camera stream is still starting. Wait a moment.");
      return;
    }
    if (!isModelLoaded) {
      toast.error("Face recognition models are still loading.");
      return;
    }
    if (samples.length >= 3) {
      toast.info("Maximum 3 samples captured. Remove one to recapture.");
      return;
    }

    setCapturing(true);
    try {
      const res = await analyzeFace(videoRef.current);
      if (res.status !== "ok" || !res.descriptor) {
        setGuidance({
          tone: "warning",
          text: res.message || "Could not detect a clear single face.",
        });
        toast.warning(res.message || "Adjust positioning and try again.");
        return;
      }

      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 240;
      canvas.getContext("2d")?.drawImage(videoRef.current, 0, 0, 320, 240);
      const previewUrl = canvas.toDataURL("image/jpeg", 0.75);

      const nextCount = samples.length + 1;
      setSamples((prev) => [
        ...prev,
        {
          descriptor: Array.from(res.descriptor!),
          qualityScore: res.qualityScore ?? 0.9,
          previewUrl,
        },
      ]);
      toast.success(`Captured sample ${nextCount} of 3`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to capture sample.");
    } finally {
      setCapturing(false);
    }
  };

  const handleSaveEnrollment = async () => {
    if (!consentChecked) {
      toast.error("Explicit biometric consent is required.");
      return;
    }
    if (samples.length === 0) {
      toast.error("Capture at least one face sample before saving.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch("/api/register-face", {
        method: "POST",
        body: JSON.stringify({
          biometricConsent: true,
          descriptors: samples.map((s) => s.descriptor),
          qualityScores: samples.map((s) => s.qualityScore),
          photoUrl: samples[0]?.previewUrl || null,
          deviceInfo: navigator.userAgent.slice(0, 80),
        }),
      });

      if (!res.ok) {
        toast.error(res.data.error || "Biometric enrollment failed.");
        return;
      }

      toast.success("Face enrollment saved securely!");
      setSamples([]);
      setShowEnrollFlow(false);
      stopCamera();
      await loadEnrollmentStatus();
      onStatusChanged?.();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save face enrollment.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBiometrics = async () => {
    setDeleting(true);
    try {
      const res = await apiFetch("/api/face-samples", { method: "DELETE" });
      if (!res.ok) {
        toast.error(res.data.error || "Failed to remove biometric data.");
        return;
      }
      toast.success("Biometric face data deleted and consent withdrawn.");
      setDeleteConfirmOpen(false);
      setSamples([]);
      setConsentChecked(false);
      setShowEnrollFlow(false);
      stopCamera();
      await loadEnrollmentStatus();
      onStatusChanged?.();
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove biometric data.");
    } finally {
      setDeleting(false);
    }
  };

  if (statusLoading) {
    return (
      <Card className="p-6">
        <p className="text-sm text-[#94A3B8]">Loading biometric enrollment status...</p>
      </Card>
    );
  }

  const student = enrollment?.student;

  return (
    <div id="face-enrollment">
      <Card className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/15 text-cyan-400">
            <ScanFace className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-[#F8FAFC]">
              Biometric Face Enrollment
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Enroll your facial descriptors with explicit consent for classroom attendance
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {student && (
            <Badge variant={student.faceRegistered ? "success" : "warning"}>
              {student.faceRegistered ? "Face Enrolled" : "Not Enrolled"}
            </Badge>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={loadEnrollmentStatus}
            aria-label="Refresh enrollment status"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {!enrollment?.linked || !student ? (
        <EmptyState
          icon={<ShieldCheck className="h-7 w-7" />}
          title="Student roll record not linked yet"
          description="Your account must be linked to a student roll/registration record by your teacher or administrator before you can enroll biometric samples."
        />
      ) : (
        <>
          {/* Student Identity & Status Summary */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-navy-900 border border-slate-800">
              <p className="text-[#94A3B8]">Student Name</p>
              <p className="text-sm font-semibold text-white mt-0.5 truncate">
                {student.displayName}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-navy-900 border border-slate-800">
              <p className="text-[#94A3B8]">Roll / Registration No</p>
              <p className="text-sm font-mono text-white mt-0.5 truncate">
                {student.registrationNumber || student.rollNumber}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-navy-900 border border-slate-800">
              <p className="text-[#94A3B8]">Consent & Samples</p>
              <p className="text-sm font-semibold text-white mt-0.5">
                {student.biometricConsent ? "Consented" : "Consent Required"} •{" "}
                {student.sampleCount} sample(s)
              </p>
            </div>
            <div className="p-3 rounded-xl bg-navy-900 border border-slate-800">
              <p className="text-[#94A3B8]">Last Updated</p>
              <p className="text-sm text-white mt-0.5">
                {student.faceUpdatedAt ? formatDateTime(student.faceUpdatedAt) : "Not enrolled"}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2.5">
            <Button
              size="sm"
              onClick={() => setShowEnrollFlow((prev) => !prev)}
            >
              <Sparkles className="h-4 w-4" />
              {showEnrollFlow
                ? "Hide Enrollment Camera"
                : student.faceRegistered
                ? "Re-enroll Face Samples"
                : "Enroll Face"}
            </Button>

            {student.faceRegistered && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setDeleteConfirmOpen(true)}
              >
                <Trash2 className="h-4 w-4" />
                Delete Biometrics & Withdraw Consent
              </Button>
            )}
          </div>

          {showEnrollFlow && (
            <div className="pt-2 space-y-4 border-t border-slate-800/80">
              {/* Biometric Data Usage Disclosure & Explicit Consent */}
              <div className="p-4 rounded-xl bg-navy-900 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-cyan-300 uppercase tracking-wide">
                    Biometric Privacy & Consent Disclosure
                  </p>
                  <Badge variant={isModelLoaded ? "success" : modelError ? "error" : "info"}>
                    {modelLoading
                      ? "Loading AI Models..."
                      : modelError
                      ? "Model Error"
                      : "Models Ready"}
                  </Badge>
                </div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  FaceTrack AI converts captured frames locally in your browser into compact
                  128-dimensional mathematical descriptors strictly to verify your presence during
                  authorized classroom attendance sessions. Only your assigned teachers and
                  administrators can run matching, and you may delete your biometric data and
                  withdraw consent at any time.
                </p>

                <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setConsentChecked(next);
                      if (!next) {
                        stopCamera();
                        setSamples([]);
                      }
                    }}
                    className="mt-0.5 h-4 w-4 accent-cyan-500"
                  />
                  <span className="text-xs text-[#F8FAFC]">
                    I explicitly consent to capture and securely store my facial descriptors for
                    automated attendance verification.
                  </span>
                </label>
              </div>

              {modelError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-3 text-xs text-red-200">
                  <span>{modelError}</span>
                  <Button size="sm" variant="secondary" onClick={reloadModels}>
                    Retry Models
                  </Button>
                </div>
              )}

              <div className="grid lg:grid-cols-12 gap-5 items-start">
                {/* Camera Viewport */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="relative aspect-video rounded-2xl bg-navy-950 border border-slate-800 overflow-hidden">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${
                        cameraStatus === "active" ? "opacity-100" : "opacity-0"
                      }`}
                    />
                    <canvas
                      ref={overlayCanvasRef}
                      className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                    />
                    {cameraStatus !== "active" && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                        {cameraError ? (
                          <AlertTriangle className="h-9 w-9 text-amber-400 mb-2" />
                        ) : (
                          <Camera className="h-9 w-9 text-slate-500 mb-2" />
                        )}
                        <p className="text-xs text-slate-300">
                          {cameraError ||
                            (consentChecked
                              ? "Click Open Camera to align your face."
                              : "Confirm biometric consent above before opening the camera.")}
                        </p>
                      </div>
                    )}
                  </div>

                  <div
                    className={`p-3 rounded-xl border text-xs ${
                      guidance.tone === "ok"
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                        : guidance.tone === "warning"
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                        : "bg-navy-900 border-slate-800 text-[#94A3B8]"
                    }`}
                  >
                    {guidance.text}
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    {cameraStatus !== "active" ? (
                      <Button
                        type="button"
                        onClick={startCamera}
                        disabled={!consentChecked}
                        loading={cameraStatus === "initializing"}
                        className="flex-1"
                      >
                        <Camera className="h-4 w-4" />
                        Open Camera
                      </Button>
                    ) : (
                      <>
                        <Button
                          type="button"
                          onClick={captureSample}
                          loading={capturing}
                          disabled={!isModelLoaded || samples.length >= 3}
                          className="flex-1"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Capture Sample ({samples.length}/3)
                        </Button>
                        <Button type="button" variant="danger" onClick={stopCamera}>
                          <CameraOff className="h-4 w-4" />
                          Stop
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {/* Captured Samples & Save */}
                <div className="lg:col-span-5 space-y-3">
                  <p className="text-xs font-semibold text-[#F8FAFC]">
                    Captured Samples ({samples.length} / 3)
                  </p>
                  {samples.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700 p-5 text-center text-xs text-slate-500">
                      No samples captured yet. Capture 1–3 clear front-facing angles.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {samples.map((s, idx) => (
                        <div
                          key={idx}
                          className="relative rounded-xl overflow-hidden border border-emerald-500/40 bg-navy-900"
                        >
                          <img
                            src={s.previewUrl}
                            alt={`Captured face sample ${idx + 1}`}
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
                          <div className="px-1 py-0.5 text-[10px] text-emerald-300 text-center">
                            {Math.round(s.qualityScore * 100)}%
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <Button
                    type="button"
                    onClick={handleSaveEnrollment}
                    loading={submitting}
                    disabled={!consentChecked || samples.length === 0}
                    className="w-full"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Save Biometric Enrollment
                  </Button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={handleDeleteBiometrics}
        title="Delete Biometric Data & Withdraw Consent"
        description="This permanently removes your stored facial descriptors and withdraws your biometric enrollment consent. Your attendance history will remain intact, and you can re-enroll anytime."
        confirmLabel="Delete My Biometrics"
        loading={deleting}
      />
      </Card>
    </div>
  );
}
