"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Camera,
  CameraOff,
  ScanFace,
  AlertTriangle,
  Play,
  Square,
  ShieldCheck,
  ShieldAlert,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  UserCheck,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api-client";
import { useFaceRecognition } from "@/hooks/useFaceRecognition";
import { BrandLogo } from "@/components/BrandLogo";
import { Button, Card, Badge } from "@/components/ui";

interface RecognitionMatchView {
  matched: boolean;
  displayName?: string;
  rollNumber?: string;
  registrationNumber?: string | null;
  departmentName?: string;
  confidence?: number;
  distance?: number | null;
  reason?: string;
}

export default function LiveScannerPage() {
  const { user, profile } = useAuth();
  const isStaff = Boolean(
    user && (profile?.role === "admin" || profile?.role === "teacher")
  );

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopRef = useRef<number | null>(null);
  const scanActiveRef = useRef<boolean>(false);
  const processingRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const lastRemoteCheckRef = useRef<number>(0);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [cameraStatus, setCameraStatus] = useState<
    "idle" | "initializing" | "active" | "denied" | "error"
  >("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const [detectionStatus, setDetectionStatus] = useState<{
    state: "idle" | "scanning" | "detected" | "matched" | "unknown" | "warning" | "error";
    title: string;
    detail: string;
    qualityScore?: number;
    descriptorDims?: number;
  }>({
    state: "idle",
    title: "Scanner Offline",
    detail:
      "Click Start Camera to grant webcam permission and run live TinyFaceDetector face analysis.",
  });

  const [matchResult, setMatchResult] = useState<RecognitionMatchView | null>(null);

  const {
    isModelLoaded,
    loading: modelLoading,
    error: modelError,
    reloadModels,
    analyzeFace,
  } = useFaceRecognition();

  const clearOverlay = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  const drawDetectionBox = useCallback(
    (
      box: { x: number; y: number; width: number; height: number } | undefined,
      color: string,
      label?: string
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

      if (label) {
        ctx.font = "600 14px Inter, sans-serif";
        const textWidth = ctx.measureText(label).width;
        ctx.fillStyle = color;
        ctx.fillRect(box.x, Math.max(0, box.y - 26), textWidth + 16, 24);
        ctx.fillStyle = "#070B18";
        ctx.fillText(label, box.x + 8, Math.max(16, box.y - 9));
      }
    },
    []
  );

  const stopScanner = useCallback(() => {
    scanActiveRef.current = false;
    setScanning(false);
    if (scanLoopRef.current) {
      window.clearInterval(scanLoopRef.current);
      scanLoopRef.current = null;
    }
    clearOverlay();
    setDetectionStatus((prev) =>
      cameraStatus === "active"
        ? {
            state: "idle",
            title: "Scanner Paused",
            detail: "Webcam stream is active. Click Start Scanner to resume detection.",
          }
        : prev
    );
  }, [cameraStatus, clearOverlay]);

  const stopCamera = useCallback(() => {
    scanActiveRef.current = false;
    setScanning(false);
    if (scanLoopRef.current) {
      window.clearInterval(scanLoopRef.current);
      scanLoopRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    clearOverlay();
    setCameraStatus("idle");
    setMatchResult(null);
    setDetectionStatus({
      state: "idle",
      title: "Camera Stopped",
      detail: "Click Start Camera whenever you are ready to scan again.",
    });
  }, [clearOverlay]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      scanActiveRef.current = false;
      if (scanLoopRef.current) {
        window.clearInterval(scanLoopRef.current);
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = list.filter((d) => d.kind === "videoinput");
      setDevices(videoInputs);
      if (videoInputs.length > 0) {
        setSelectedDeviceId((prev) => prev || videoInputs[0].deviceId);
      }
    } catch {
      // ignore enumeration errors
    }
  }, []);

  const startCamera = async (overrideDeviceId?: string) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus("error");
      const msg =
        "Camera access is unavailable in this browser context (HTTPS or localhost is required).";
      setCameraError(msg);
      setDetectionStatus({ state: "error", title: "Camera Unavailable", detail: msg });
      return;
    }

    stopCamera();
    setCameraStatus("initializing");
    setCameraError(null);
    setDetectionStatus({
      state: "idle",
      title: "Requesting Camera Permission...",
      detail: "Approve the browser camera permission prompt to open the live stream.",
    });

    try {
      const devId = overrideDeviceId ?? selectedDeviceId;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: devId
          ? { deviceId: { exact: devId }, width: { ideal: 640 }, height: { ideal: 480 } }
          : { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });

      if (!isMountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          toast.warning("Camera disconnected.");
          stopCamera();
        };
      }

      setCameraStatus("active");
      setDetectionStatus({
        state: "idle",
        title: "Camera Active",
        detail: isModelLoaded
          ? "Press Start Scanner to begin live face detection."
          : "Camera active. Waiting for TinyFaceDetector models to finish loading...",
      });
      await refreshDevices();
    } catch (err: any) {
      const name = err?.name || "";
      let message = err?.message || "Unable to access camera.";
      let status: "denied" | "error" = "error";

      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        status = "denied";
        message =
          "Camera permission denied. Allow camera access in your browser site settings and retry.";
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        message = "No webcam or camera device was detected on this machine.";
      } else if (name === "NotReadableError" || name === "TrackStartError") {
        message = "Camera is currently busy in another application.";
      }

      setCameraStatus(status);
      setCameraError(message);
      setDetectionStatus({
        state: "error",
        title: status === "denied" ? "Camera Permission Denied" : "Camera Error",
        detail: message,
      });
      toast.error(message);
    }
  };

  const runDetectionCycle = useCallback(async () => {
    if (processingRef.current || !scanActiveRef.current || !videoRef.current || !isModelLoaded) {
      return;
    }
    processingRef.current = true;

    try {
      const analysis = await analyzeFace(videoRef.current);
      if (!scanActiveRef.current) return;

      if (analysis.status === "not_ready") return;

      if (analysis.status === "no_face") {
        drawDetectionBox(undefined, "#94A3B8");
        setMatchResult(null);
        setDetectionStatus({
          state: "scanning",
          title: "No Face Detected",
          detail: "Position a single face clearly inside the camera frame.",
        });
        return;
      }

      if (analysis.status === "multi_face" || analysis.status === "low_quality") {
        drawDetectionBox(analysis.box, "#F59E0B", "Adjust Framing");
        setMatchResult(null);
        setDetectionStatus({
          state: "warning",
          title:
            analysis.status === "multi_face"
              ? "Multiple Faces Detected"
              : "Low Quality / Lighting Warning",
          detail: analysis.message || "Adjust framing and lighting.",
          qualityScore: analysis.qualityScore,
        });
        return;
      }

      if (!analysis.descriptor) return;

      const qualityPct = Math.round((analysis.qualityScore ?? 0.9) * 100);

      // If not authenticated as Teacher/Admin, display genuine detection + 128-d descriptor extraction
      // without leaking student biometrics or marking attendance.
      if (!isStaff) {
        drawDetectionBox(analysis.box, "#10B981", `Face Detected (${qualityPct}%)`);
        setMatchResult(null);
        setDetectionStatus({
          state: "detected",
          title: "Face Detected",
          detail:
            "TinyFaceDetector + 68-landmark alignment extracted a 128-d descriptor. Sign in as a Teacher to match against enrolled Supabase student records.",
          qualityScore: analysis.qualityScore,
          descriptorDims: analysis.descriptor.length,
        });
        return;
      }

      // Authorized Teacher/Admin: query /api/recognize-face (read-only match check; never marks attendance)
      const now = Date.now();
      if (now - lastRemoteCheckRef.current < 2200) {
        drawDetectionBox(
          analysis.box,
          matchResult?.matched ? "#10B981" : "#06B6D4",
          matchResult?.matched
            ? `${matchResult.displayName} (${matchResult.confidence}%)`
            : `Face Detected (${qualityPct}%)`
        );
        return;
      }
      lastRemoteCheckRef.current = now;

      const res = await apiFetch<{
        matched?: boolean;
        confidence?: number;
        distance?: number | null;
        reason?: string;
        student?: {
          displayName: string;
          rollNumber: string;
          registrationNumber?: string | null;
          departmentName?: string;
        };
      }>("/api/recognize-face", {
        method: "POST",
        body: JSON.stringify({
          descriptor: Array.from(analysis.descriptor),
        }),
      });

      if (!scanActiveRef.current) return;

      if (!res.ok) {
        drawDetectionBox(analysis.box, "#F59E0B", `Face Detected (${qualityPct}%)`);
        setDetectionStatus({
          state: "warning",
          title: "Detection Active — Matching Unavailable",
          detail: res.data.error || "Unable to verify against enrolled records.",
          qualityScore: analysis.qualityScore,
          descriptorDims: analysis.descriptor.length,
        });
        return;
      }

      if (res.data.matched && res.data.student) {
        const student = res.data.student;
        drawDetectionBox(
          analysis.box,
          "#10B981",
          `${student.displayName} (${res.data.confidence}%)`
        );
        setMatchResult({
          matched: true,
          displayName: student.displayName,
          rollNumber: student.rollNumber,
          registrationNumber: student.registrationNumber || null,
          departmentName: student.departmentName,
          confidence: res.data.confidence,
          distance: res.data.distance,
        });
        setDetectionStatus({
          state: "matched",
          title: `Matched: ${student.displayName}`,
          detail:
            "Matched against consented Supabase enrollment. Open Attendance Scanner with an active session to mark attendance.",
          qualityScore: analysis.qualityScore,
          descriptorDims: analysis.descriptor.length,
        });
      } else {
        drawDetectionBox(analysis.box, "#EF4444", "Unknown / Not Enrolled");
        setMatchResult({
          matched: false,
          confidence: res.data.confidence,
          distance: res.data.distance,
          reason: res.data.reason,
        });
        setDetectionStatus({
          state: "unknown",
          title: "Face Detected — No Match",
          detail:
            res.data.reason ||
            "Detected face did not match an enrolled consented student record.",
          qualityScore: analysis.qualityScore,
          descriptorDims: analysis.descriptor.length,
        });
      }
    } finally {
      processingRef.current = false;
    }
  }, [analyzeFace, drawDetectionBox, isModelLoaded, isStaff, matchResult]);

  const startScanner = () => {
    if (cameraStatus !== "active") {
      toast.error("Start the camera first.");
      return;
    }
    if (!isModelLoaded) {
      toast.error("AI models are still loading.");
      return;
    }
    scanActiveRef.current = true;
    setScanning(true);
    setDetectionStatus({
      state: "scanning",
      title: "Scanning Active",
      detail: "Looking for a single face in the live webcam stream...",
    });
    if (scanLoopRef.current) window.clearInterval(scanLoopRef.current);
    void runDetectionCycle();
    scanLoopRef.current = window.setInterval(runDetectionCycle, 900);
  };

  return (
    <div className="min-h-screen bg-navy-950 text-[#F8FAFC] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 h-16 bg-navy-950/85 backdrop-blur-xl border-b border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4 min-w-0">
          <BrandLogo />
          <Link
            href="/"
            className="hidden sm:inline-flex items-center gap-1.5 text-xs text-[#94A3B8] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </div>

        <div className="flex items-center gap-2.5">
          {isStaff ? (
            <Link href="/face-recognition">
              <Button size="sm">
                Attendance Scanner
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          ) : user ? (
            <Link href="/dashboard">
              <Button size="sm" variant="secondary">
                Dashboard
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          ) : (
            <Link href="/login?next=%2Fface-recognition">
              <Button size="sm">
                <Lock className="h-3.5 w-3.5" />
                Teacher Sign In
              </Button>
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <Link
              href="/"
              className="sm:hidden inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Home
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
              Live Face Recognition Scanner
            </h1>
            <p className="text-sm text-[#94A3B8] mt-1">
              Real-time browser face detection using TensorFlow.js & TinyFaceDetector
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isModelLoaded ? "success" : modelError ? "error" : "info"}>
              {modelLoading
                ? "Loading AI Models..."
                : modelError
                ? "Model Error"
                : "TinyFaceDetector Ready"}
            </Badge>
            <Badge
              variant={
                cameraStatus === "active"
                  ? "success"
                  : cameraStatus === "denied" || cameraStatus === "error"
                  ? "error"
                  : "default"
              }
            >
              {cameraStatus === "active"
                ? scanning
                  ? "Scanner Running"
                  : "Webcam Active"
                : cameraStatus === "denied"
                ? "Permission Denied"
                : cameraStatus === "error"
                ? "Camera Error"
                : "Webcam Offline"}
            </Badge>
          </div>
        </div>

        {modelError && (
          <Card className="p-4 border-red-500/30 bg-red-500/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-red-200">
              <AlertTriangle className="h-5 w-5 text-red-400 shrink-0" />
              <span>{modelError}</span>
            </div>
            <Button size="sm" variant="secondary" onClick={reloadModels}>
              Retry Models
            </Button>
          </Card>
        )}

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Webcam Viewport & Controls */}
          <Card className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
                <ScanFace className="h-4 w-4 text-cyan-400" />
                <span>Live Webcam Feed</span>
              </div>

              {devices.length > 1 && (
                <select
                  value={selectedDeviceId}
                  onChange={(e) => {
                    setSelectedDeviceId(e.target.value);
                    if (cameraStatus === "active") {
                      startCamera(e.target.value);
                    }
                  }}
                  aria-label="Select camera device"
                  className="h-9 px-3 rounded-xl bg-navy-900 border border-slate-700 text-xs text-white"
                >
                  {devices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              )}
            </div>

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
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-navy-800 border border-slate-700 flex items-center justify-center mb-3">
                    {cameraError ? (
                      <AlertTriangle className="h-7 w-7 text-amber-400" />
                    ) : (
                      <Camera className="h-7 w-7 text-cyan-400" />
                    )}
                  </div>
                  <p className="text-sm font-semibold text-white">
                    {cameraStatus === "denied"
                      ? "Camera Permission Denied"
                      : cameraError
                      ? "Camera Unavailable"
                      : "Camera Inactive"}
                  </p>
                  <p className="text-xs text-[#94A3B8] mt-1 max-w-sm">
                    {cameraError ||
                      "Click Start Camera below to request webcam access and preview live face detection."}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-3">
              {cameraStatus !== "active" ? (
                <Button
                  type="button"
                  onClick={() => startCamera()}
                  loading={cameraStatus === "initializing"}
                  className="flex-1"
                >
                  <Camera className="h-4 w-4" />
                  Start Camera
                </Button>
              ) : (
                <>
                  {!scanning ? (
                    <Button
                      type="button"
                      onClick={startScanner}
                      disabled={!isModelLoaded}
                      className="flex-1"
                    >
                      <Play className="h-4 w-4" />
                      Start Scanner
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={stopScanner}
                      variant="secondary"
                      className="flex-1"
                    >
                      <Square className="h-4 w-4" />
                      Stop Scanner
                    </Button>
                  )}
                  <Button type="button" onClick={stopCamera} variant="danger">
                    <CameraOff className="h-4 w-4" />
                    Turn Off Camera
                  </Button>
                </>
              )}
            </div>
          </Card>

          {/* Detection & Supabase Recognition Status Panel */}
          <div className="lg:col-span-5 space-y-5">
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-cyan-400" />
                  Genuine Detection Status
                </h2>
                <Badge
                  variant={
                    detectionStatus.state === "detected" ||
                    detectionStatus.state === "matched"
                      ? "success"
                      : detectionStatus.state === "warning"
                      ? "warning"
                      : detectionStatus.state === "unknown" ||
                        detectionStatus.state === "error"
                      ? "error"
                      : "info"
                  }
                >
                  {detectionStatus.title}
                </Badge>
              </div>

              <div
                className={`p-4 rounded-xl border text-xs sm:text-sm space-y-2 ${
                  detectionStatus.state === "detected" ||
                  detectionStatus.state === "matched"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                    : detectionStatus.state === "warning"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                    : detectionStatus.state === "unknown" ||
                      detectionStatus.state === "error"
                    ? "bg-red-500/10 border-red-500/30 text-red-200"
                    : "bg-navy-900 border-slate-800 text-[#94A3B8]"
                }`}
              >
                <p className="font-semibold text-white">{detectionStatus.title}</p>
                <p className="leading-relaxed">{detectionStatus.detail}</p>
                {(detectionStatus.qualityScore !== undefined ||
                  detectionStatus.descriptorDims !== undefined) && (
                  <div className="pt-1 flex flex-wrap gap-3 text-xs text-slate-300 font-mono">
                    {detectionStatus.qualityScore !== undefined && (
                      <span>
                        Detection Score: {Math.round(detectionStatus.qualityScore * 100)}%
                      </span>
                    )}
                    {detectionStatus.descriptorDims !== undefined && (
                      <span>Vector: {detectionStatus.descriptorDims}-d</span>
                    )}
                  </div>
                )}
              </div>

              {matchResult && matchResult.matched && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      Enrolled Supabase Match
                    </span>
                    <Badge variant="success">{matchResult.confidence}% Confidence</Badge>
                  </div>
                  <p className="text-base font-bold text-white">
                    {matchResult.displayName}
                  </p>
                  <p className="text-xs text-slate-300 font-mono">
                    Roll: {matchResult.rollNumber}
                    {matchResult.registrationNumber
                      ? ` • Reg: ${matchResult.registrationNumber}`
                      : ""}
                    {matchResult.departmentName ? ` • ${matchResult.departmentName}` : ""}
                  </p>
                </div>
              )}

              {matchResult && !matchResult.matched && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                  No enrolled match above threshold (best similarity{" "}
                  {matchResult.confidence ?? 0}%).
                </div>
              )}
            </Card>

            {/* Attendance Guard Notice */}
            <Card className="space-y-3">
              <div className="flex items-start gap-2.5 text-xs text-[#94A3B8]">
                <ShieldAlert className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="font-semibold text-white">
                    Attendance Marking Guard Enabled
                  </p>
                  <p className="leading-relaxed">
                    Attendance is never marked from this preview route. Recording attendance
                    requires signing in as an authorized Teacher or Admin and opening an active
                    attendance session.
                  </p>
                </div>
              </div>

              {isStaff ? (
                <Link href="/face-recognition" className="block">
                  <Button className="w-full" size="sm">
                    <UserCheck className="h-4 w-4" />
                    Open Teacher Session Attendance Scanner
                  </Button>
                </Link>
              ) : (
                <Link href="/login?next=%2Fface-recognition" className="block">
                  <Button variant="secondary" className="w-full" size="sm">
                    <Lock className="h-4 w-4" />
                    Sign In as Teacher to Match & Mark Attendance
                  </Button>
                </Link>
              )}
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
