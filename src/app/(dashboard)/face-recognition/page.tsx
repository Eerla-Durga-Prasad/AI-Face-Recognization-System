"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Camera,
  CameraOff,
  ScanFace,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ShieldAlert,
  Play,
  Square,
  Plus,
  Users,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { useFaceRecognition } from "@/hooks/useFaceRecognition";
import {
  Button,
  Card,
  Badge,
  Input,
  Select,
  Modal,
  EmptyState,
} from "@/components/ui";
import type {
  AttendanceSession,
  ClassGroup,
  Department,
  Subject,
} from "@/types";

interface EnrolledTemplate {
  studentId: string;
  displayName: string;
  rollNumber: string;
  departmentId: string | null;
  departmentName: string;
  classId: string | null;
  year: number;
  section: string;
  descriptor: number[];
}

interface ScanFeedEntry {
  id: string;
  studentId: string;
  displayName: string;
  rollNumber: string;
  confidence: number;
  status: "marked" | "duplicate" | "rejected";
  timestamp: string;
  note: string;
}

export default function LiveFaceScannerPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopRef = useRef<number | null>(null);
  const processingRef = useRef<boolean>(false);
  const cooldownMapRef = useRef<Map<string, number>>(new Map());

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [cameraStatus, setCameraStatus] = useState<
    "idle" | "initializing" | "active" | "denied" | "error"
  >("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const [templates, setTemplates] = useState<EnrolledTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);

  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [distanceThreshold, setDistanceThreshold] = useState(0.52);

  const [recognitionState, setRecognitionState] = useState<{
    badge: "idle" | "detecting" | "matched" | "unknown" | "warning";
    message: string;
    lastMatch?: {
      displayName: string;
      rollNumber: string;
      departmentName: string;
      confidence: number;
    };
  }>({
    badge: "idle",
    message: "Start camera and press Start Scanner to begin identifying enrolled students.",
  });

  const [scanLog, setScanLog] = useState<ScanFeedEntry[]>([]);
  const [createSessionOpen, setCreateSessionOpen] = useState(false);

  const {
    isModelLoaded,
    loading: modelLoading,
    error: modelError,
    reloadModels,
    analyzeFace,
    matchDescriptorLocally,
  } = useFaceRecognition();

  const loadScannerContext = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const [tplRes, deptRes, subRes, clsRes, sessRes, cfgRes] = await Promise.all([
        apiFetch<EnrolledTemplate[]>("/api/face-samples"),
        apiFetch<Department[]>("/api/departments"),
        apiFetch<Subject[]>("/api/subjects"),
        apiFetch<ClassGroup[]>("/api/classes"),
        apiFetch<AttendanceSession[]>("/api/sessions"),
        apiFetch<any>("/api/settings"),
      ]);

      if (tplRes.ok && Array.isArray(tplRes.data.data)) {
        setTemplates(tplRes.data.data);
      }
      if (deptRes.ok && Array.isArray(deptRes.data.data)) {
        setDepartments(deptRes.data.data);
      }
      if (subRes.ok && Array.isArray(subRes.data.data)) {
        setSubjects(subRes.data.data);
        if (subRes.data.data.length > 0 && !selectedSubjectId) {
          setSelectedSubjectId(subRes.data.data[0].id);
        }
      }
      if (clsRes.ok && Array.isArray(clsRes.data.data)) {
        setClasses(clsRes.data.data);
        if (clsRes.data.data.length > 0 && !selectedClassId) {
          setSelectedClassId(clsRes.data.data[0].id);
        }
      }
      if (sessRes.ok && Array.isArray(sessRes.data.data)) {
        setSessions(sessRes.data.data);
        const active = sessRes.data.data.find((s) => s.status === "active");
        if (active && !selectedSessionId) {
          setSelectedSessionId(active.id);
        }
      }
      if (cfgRes.ok && cfgRes.data.data?.recognitionDistanceThreshold) {
        setDistanceThreshold(cfgRes.data.data.recognitionDistanceThreshold);
      }
    } finally {
      setLoadingTemplates(false);
    }
  }, [selectedClassId, selectedSessionId, selectedSubjectId]);

  useEffect(() => {
    loadScannerContext();
  }, [loadScannerContext]);

  const stopCamera = useCallback(() => {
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
    const canvas = overlayCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setCameraStatus("idle");
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all.filter((d) => d.kind === "videoinput");
      setDevices(videoInputs);
      if (videoInputs.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(videoInputs[0].deviceId);
      }
    } catch {
      // ignore enumeration errors
    }
  }, [selectedDeviceId]);

  const startCamera = async (overrideDeviceId?: string) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus("error");
      setCameraError("Browser does not support camera capture (HTTPS or localhost required).");
      return;
    }

    stopCamera();
    setCameraStatus("initializing");
    setCameraError(null);

    try {
      const devId = overrideDeviceId ?? selectedDeviceId;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: devId
          ? { deviceId: { exact: devId }, width: { ideal: 640 }, height: { ideal: 480 } }
          : { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      // Listen for unexpected camera disconnection
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          toast.warning("Camera disconnected.");
          stopCamera();
        };
      }

      setCameraStatus("active");
      setRecognitionState({
        badge: "idle",
        message: "Camera ready. Click Start Scanner to detect and match students.",
      });
      await refreshDevices();
    } catch (err: any) {
      const name = err?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraStatus("denied");
        setCameraError("Camera permission denied. Allow camera access in browser settings.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setCameraStatus("error");
        setCameraError("No camera device detected on this machine.");
      } else if (name === "NotReadableError" || name === "TrackStartError") {
        setCameraStatus("error");
        setCameraError("Camera is already in use by another application.");
      } else {
        setCameraStatus("error");
        setCameraError(err?.message || "Failed to initialize camera.");
      }
      toast.error("Unable to start camera.");
    }
  };

  const drawBoundingBox = (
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
  };

  const runSingleRecognitionCycle = useCallback(async () => {
    if (processingRef.current || !videoRef.current || !isModelLoaded) return;
    processingRef.current = true;

    try {
      const analysis = await analyzeFace(videoRef.current);

      if (analysis.status === "not_ready") {
        return;
      }

      if (analysis.status === "no_face") {
        drawBoundingBox(undefined, "#94A3B8");
        setRecognitionState({
          badge: "detecting",
          message: "Waiting for a face in camera frame...",
        });
        return;
      }

      if (analysis.status === "multi_face" || analysis.status === "low_quality") {
        drawBoundingBox(analysis.box, "#F59E0B", "Adjust Framing");
        setRecognitionState({
          badge: "warning",
          message: analysis.message || "Only one clear face allowed.",
        });
        return;
      }

      if (!analysis.descriptor) return;

      if (templates.length === 0) {
        drawBoundingBox(analysis.box, "#F59E0B", "No Enrolled Faces");
        setRecognitionState({
          badge: "warning",
          message: "No enrolled face descriptors found. Register student face samples first.",
        });
        return;
      }

      const localMatch = matchDescriptorLocally(
        analysis.descriptor,
        templates,
        distanceThreshold
      );

      if (!localMatch.matched || !localMatch.match) {
        drawBoundingBox(analysis.box, "#EF4444", "Unknown Face");
        setRecognitionState({
          badge: "unknown",
          message: `Unknown face rejected (best distance ${localMatch.bestDistance ?? "N/A"}, threshold ${distanceThreshold}).`,
        });
        return;
      }

      const matched = localMatch.match;
      drawBoundingBox(
        analysis.box,
        "#10B981",
        `${matched.displayName} (${matched.confidence}%)`
      );

      // Prevent rapid duplicate API spam for same matched student within 10s
      const lastAttempt = cooldownMapRef.current.get(matched.studentId) || 0;
      if (Date.now() - lastAttempt < 10_000) {
        setRecognitionState({
          badge: "matched",
          message: `Verified ${matched.displayName} (${matched.rollNumber})`,
          lastMatch: {
            displayName: matched.displayName,
            rollNumber: matched.rollNumber,
            departmentName: matched.departmentName || "Assigned",
            confidence: matched.confidence,
          },
        });
        return;
      }
      cooldownMapRef.current.set(matched.studentId, Date.now());

      // Server-side verification & attendance insertion
      const markRes = await apiFetch<{ duplicate?: boolean; message?: string }>(
        "/api/mark-attendance",
        {
          method: "POST",
          body: JSON.stringify({
            studentId: matched.studentId,
            sessionId: selectedSessionId || null,
            subjectId: selectedSubjectId || null,
            classId: selectedClassId || null,
            status: "present",
            recognitionMethod: "face_recognition",
            confidence: matched.confidence,
            deviceInfo: "Live Face Scanner",
            browserInfo: navigator.userAgent.slice(0, 60),
          }),
        }
      );

      const timeStr = new Date().toLocaleTimeString();

      if (markRes.ok) {
        toast.success(`Marked Present: ${matched.displayName} (${matched.confidence}%)`);
        setRecognitionState({
          badge: "matched",
          message: `Attendance marked for ${matched.displayName}`,
          lastMatch: {
            displayName: matched.displayName,
            rollNumber: matched.rollNumber,
            departmentName: matched.departmentName || "Assigned",
            confidence: matched.confidence,
          },
        });
        setScanLog((prev) => [
          {
            id: `${matched.studentId}-${Date.now()}`,
            studentId: matched.studentId,
            displayName: matched.displayName,
            rollNumber: matched.rollNumber,
            confidence: matched.confidence,
            status: "marked",
            timestamp: timeStr,
            note: "Attendance recorded",
          },
          ...prev.slice(0, 19),
        ]);
      } else if (markRes.status === 409 || markRes.data.duplicate) {
        setRecognitionState({
          badge: "matched",
          message: `${matched.displayName} already marked for this session.`,
          lastMatch: {
            displayName: matched.displayName,
            rollNumber: matched.rollNumber,
            departmentName: matched.departmentName || "Assigned",
            confidence: matched.confidence,
          },
        });
        setScanLog((prev) => {
          const alreadyLogged = prev.some(
            (e) => e.studentId === matched.studentId && e.status === "duplicate"
          );
          if (alreadyLogged) return prev;
          return [
            {
              id: `${matched.studentId}-${Date.now()}`,
              studentId: matched.studentId,
              displayName: matched.displayName,
              rollNumber: matched.rollNumber,
              confidence: matched.confidence,
              status: "duplicate",
              timestamp: timeStr,
              note: "Already marked in session",
            },
            ...prev.slice(0, 19),
          ];
        });
      } else {
        toast.error(markRes.data.error || "Failed to save attendance");
      }
    } finally {
      processingRef.current = false;
    }
  }, [
    isModelLoaded,
    analyzeFace,
    templates,
    matchDescriptorLocally,
    distanceThreshold,
    selectedSessionId,
    selectedSubjectId,
    selectedClassId,
  ]);

  const startScanner = () => {
    if (cameraStatus !== "active") {
      toast.error("Start the camera first.");
      return;
    }
    if (!isModelLoaded) {
      toast.error("AI models are still loading.");
      return;
    }
    setScanning(true);
    setRecognitionState({
      badge: "detecting",
      message: "Scanner running — position student face in view...",
    });
    if (scanLoopRef.current) window.clearInterval(scanLoopRef.current);
    scanLoopRef.current = window.setInterval(runSingleRecognitionCycle, 1200);
  };

  const stopScanner = () => {
    setScanning(false);
    if (scanLoopRef.current) {
      window.clearInterval(scanLoopRef.current);
      scanLoopRef.current = null;
    }
    drawBoundingBox(undefined, "#94A3B8");
    setRecognitionState({
      badge: "idle",
      message: "Scanner paused.",
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
            Live Face Scanner
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Real-time facial detection and session-bound attendance verification
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isModelLoaded ? "success" : modelError ? "error" : "info"}>
            {modelLoading
              ? "Loading Models..."
              : modelError
              ? "Model Load Failed"
              : "AI Models Loaded"}
          </Badge>
          <Badge variant={templates.length > 0 ? "violet" : "warning"}>
            {loadingTemplates
              ? "Loading Enrolled Faces..."
              : `${templates.length} Enrolled Student(s)`}
          </Badge>
          <Button variant="secondary" size="sm" onClick={loadScannerContext}>
            <RefreshCw className="h-4 w-4" />
            Sync Roster
          </Button>
        </div>
      </div>

      {modelError && (
        <Card className="p-4 border-red-500/30 bg-red-500/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm text-red-200">
            <AlertTriangle className="h-5 w-5 text-red-400 flex-shrink-0" />
            <span>{modelError}</span>
          </div>
          <Button size="sm" variant="secondary" onClick={reloadModels}>
            Retry Models
          </Button>
        </Card>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Camera & Live Overlay */}
        <div className="lg:col-span-8 space-y-4">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    cameraStatus === "active"
                      ? "bg-emerald-400 animate-pulse"
                      : cameraStatus === "denied" || cameraStatus === "error"
                      ? "bg-red-400"
                      : "bg-slate-600"
                  }`}
                />
                <span className="text-sm font-medium text-slate-200">
                  {cameraStatus === "active"
                    ? scanning
                      ? "Scanner Active"
                      : "Camera Preview Ready"
                    : cameraStatus === "initializing"
                    ? "Initializing Camera..."
                    : cameraStatus === "denied"
                    ? "Permission Denied"
                    : cameraStatus === "error"
                    ? "Camera Unavailable"
                    : "Camera Offline"}
                </span>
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
                  className="h-9 px-3 rounded-xl bg-[#0D1426] border border-slate-700 text-xs text-white"
                >
                  {devices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Viewport */}
            <div className="relative aspect-video rounded-2xl bg-[#070B18] border border-slate-800 overflow-hidden">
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
                  <div className="w-16 h-16 rounded-2xl bg-[#111B32] border border-slate-700 flex items-center justify-center mb-3">
                    {cameraError ? (
                      <AlertTriangle className="h-8 w-8 text-amber-400" />
                    ) : (
                      <ScanFace className="h-8 w-8 text-cyan-400" />
                    )}
                  </div>
                  <p className="text-sm font-medium text-white">
                    {cameraError || "Camera is currently offline"}
                  </p>
                  <p className="text-xs text-[#94A3B8] mt-1 max-w-sm">
                    {cameraError
                      ? "Check permissions or connect a camera, then try again."
                      : "Click Start Camera below to preview video and activate live face detection."}
                  </p>
                </div>
              )}
            </div>

            {/* Status Strip */}
            <div
              className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs sm:text-sm ${
                recognitionState.badge === "matched"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                  : recognitionState.badge === "unknown"
                  ? "bg-red-500/10 border-red-500/30 text-red-200"
                  : recognitionState.badge === "warning"
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                  : "bg-[#0D1426] border-slate-800 text-slate-300"
              }`}
            >
              <span>{recognitionState.message}</span>
              {recognitionState.lastMatch && (
                <Badge variant="success">
                  {recognitionState.lastMatch.confidence}% Match
                </Badge>
              )}
            </div>

            {/* Controls */}
            <div className="flex flex-wrap gap-3">
              {cameraStatus !== "active" ? (
                <Button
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
                      onClick={startScanner}
                      disabled={!isModelLoaded}
                      className="flex-1"
                    >
                      <Play className="h-4 w-4" />
                      Start Scanner
                    </Button>
                  ) : (
                    <Button
                      onClick={stopScanner}
                      variant="secondary"
                      className="flex-1"
                    >
                      <Square className="h-4 w-4" />
                      Stop Scanner
                    </Button>
                  )}
                  <Button onClick={stopCamera} variant="danger">
                    <CameraOff className="h-4 w-4" />
                    Turn Off Camera
                  </Button>
                </>
              )}
            </div>

            <div className="p-3 rounded-xl bg-[#0D1426] border border-slate-800/80 flex items-start gap-2.5 text-xs text-[#94A3B8]">
              <ShieldAlert className="h-4 w-4 text-cyan-400 flex-shrink-0 mt-0.5" />
              <span>
                Note: Recognition compares 128-d facial vectors against enrolled templates.
                Dedicated hardware anti-spoofing is not assumed; faculty can review or adjust
                any attendance record under{" "}
                <Link href="/attendance" className="text-cyan-400 underline">
                  Attendance Management
                </Link>
                .
              </span>
            </div>
          </Card>
        </div>

        {/* Session Configuration & Recent Recognition Feed */}
        <div className="lg:col-span-4 space-y-5">
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
                <Settings2 className="h-4 w-4 text-cyan-400" />
                Session & Threshold
              </h2>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setCreateSessionOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                New Session
              </Button>
            </div>

            {sessions.length > 0 && (
              <Select
                label="Active Session"
                value={selectedSessionId}
                onChange={(e) => setSelectedSessionId(e.target.value)}
              >
                <option value="">Date + Subject Mode</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.session_date})
                  </option>
                ))}
              </Select>
            )}

            <Select
              label="Subject"
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
            >
              <option value="">Auto-assign / General</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} — {sub.name}
                </option>
              ))}
            </Select>

            <Select
              label="Class / Cohort"
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
            >
              <option value="">Student Default Class</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} (Sec {cls.section})
                </option>
              ))}
            </Select>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-300 font-medium">
                  Max Euclidean Distance
                </span>
                <span className="text-cyan-400 font-mono">
                  {distanceThreshold.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.35}
                max={0.65}
                step={0.01}
                value={distanceThreshold}
                onChange={(e) => setDistanceThreshold(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Lower values are stricter (fewer false positives). Recommended: 0.48–0.55.
              </p>
            </div>
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Scanner Feed
              </h2>
              <Badge variant="info">
                {scanLog.filter((s) => s.status === "marked").length} Marked
              </Badge>
            </div>

            {templates.length === 0 && !loadingTemplates ? (
              <EmptyState
                icon={<Users className="h-6 w-6" />}
                title="No face templates enrolled"
                description="Register a student with face samples before running live recognition."
                action={
                  <Link href="/students/register">
                    <Button size="sm">Enroll Student Face</Button>
                  </Link>
                }
              />
            ) : scanLog.length === 0 ? (
              <p className="text-xs text-[#94A3B8] text-center py-6">
                Recognized students and duplicate checks will appear here.
              </p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {scanLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-[#0D1426] border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {entry.displayName}
                      </p>
                      <p className="text-[11px] text-[#94A3B8]">
                        {entry.rollNumber} • {entry.timestamp} • {entry.note}
                      </p>
                    </div>
                    <Badge
                      variant={
                        entry.status === "marked"
                          ? "success"
                          : entry.status === "duplicate"
                          ? "info"
                          : "error"
                      }
                    >
                      {entry.confidence}%
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {createSessionOpen && (
        <NewSessionModal
          departments={departments}
          subjects={subjects}
          classes={classes}
          onClose={() => setCreateSessionOpen(false)}
          onCreated={(newSess) => {
            setCreateSessionOpen(false);
            setSessions((prev) => [newSess, ...prev]);
            setSelectedSessionId(newSess.id);
          }}
        />
      )}
    </div>
  );
}

function NewSessionModal({
  departments,
  subjects,
  classes,
  onClose,
  onCreated,
}: {
  departments: Department[];
  subjects: Subject[];
  classes: ClassGroup[];
  onClose: () => void;
  onCreated: (session: AttendanceSession) => void;
}) {
  const [title, setTitle] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || "");
  const [classId, setClassId] = useState(classes[0]?.id || "");
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<AttendanceSession>("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          title,
          departmentId: departmentId || null,
          subjectId: subjectId || null,
          classId: classId || null,
        }),
      });
      if (!res.ok) {
        toast.error(res.data.error || "Could not create session");
        return;
      }
      toast.success("Attendance session started!");
      onCreated(res.data.data);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Start Attendance Session" maxWidth="sm">
      <form onSubmit={handleCreate} className="space-y-4">
        <Input
          label="Session Title"
          placeholder="e.g., CS301 Morning Lecture"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        <Select
          label="Department"
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
        >
          <option value="">All / Optional</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
        <Select
          label="Subject"
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
        >
          <option value="">Optional</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.code})
            </option>
          ))}
        </Select>
        <Select
          label="Class"
          value={classId}
          onChange={(e) => setClassId(e.target.value)}
        >
          <option value="">Optional</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} - {c.section}
            </option>
          ))}
        </Select>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Start Session
          </Button>
        </div>
      </form>
    </Modal>
  );
}
