"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Badge } from "@/components/ui";
import { BrandLogo } from "@/components/BrandLogo";
import { useFaceRecognition } from "@/hooks/useFaceRecognition";
import { apiFetch } from "@/lib/api-client";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
  ArrowLeft,
} from "lucide-react";
import { toast } from "sonner";

export default function FaceVerifyPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isMountedRef = useRef(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [statusMessage, setStatusMessage] = useState(
    "Start your camera to test live face detection and descriptor extraction."
  );
  const [matchResult, setMatchResult] = useState<{
    matched: boolean;
    name?: string;
    confidence?: number;
  } | null>(null);

  const { user, setFaceVerified } = useAuth();
  const router = useRouter();
  const { isModelLoaded, loading: modelLoading, error: modelError, analyzeFace } =
    useFaceRecognition();

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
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

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Camera capture is unavailable in this browser context.");
      setStatusMessage("Camera capture requires HTTPS or localhost.");
      return;
    }

    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
      if (!isMountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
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
      setMatchResult(null);
      setStatusMessage("Camera active. Click Verify Face when centered in frame.");
    } catch {
      toast.error("Camera permission denied or device unavailable.");
      setStatusMessage("Camera access denied. Check browser permissions.");
    }
  };

  const handleVerify = async () => {
    if (!videoRef.current || !isStreaming) return;
    if (!isModelLoaded) {
      toast.error("AI models are still loading.");
      return;
    }

    setVerifying(true);
    setMatchResult(null);
    try {
      const analysis = await analyzeFace(videoRef.current);
      if (analysis.status !== "ok" || !analysis.descriptor) {
        setStatusMessage(analysis.message || "Could not detect a clear single face.");
        toast.warning(analysis.message || "Adjust positioning and retry.");
        return;
      }

      const res = await apiFetch<{
        matched?: boolean;
        confidence?: number;
        student?: { displayName: string };
        reason?: string;
      }>("/api/recognize-face", {
        method: "POST",
        body: JSON.stringify({ descriptor: Array.from(analysis.descriptor) }),
      });

      if (!res.ok) {
        toast.info(res.data.error || "Face matching requires enrolled faculty/admin access.");
        setStatusMessage(res.data.error || "Verification check completed.");
        return;
      }

      if (res.data.matched && res.data.student) {
        setMatchResult({
          matched: true,
          name: res.data.student.displayName,
          confidence: res.data.confidence,
        });
        setFaceVerified(true);
        setStatusMessage(`Verified: ${res.data.student.displayName}`);
        toast.success(`Matched ${res.data.student.displayName}`);
      } else {
        setMatchResult({ matched: false, confidence: res.data.confidence });
        setStatusMessage(res.data.reason || "No matching enrolled face found.");
        toast.warning("No matching face found in enrolled database.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Verification error");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-navy-950 p-4">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <BrandLogo />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
            Biometric Verification Check
          </h1>
          <p className="text-sm text-[#94A3B8]">{statusMessage}</p>
        </div>

        <div className="glass-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between text-xs">
            <Badge variant={isModelLoaded ? "success" : modelError ? "error" : "info"}>
              {modelLoading
                ? "Loading AI Models..."
                : modelError
                ? "Model Error"
                : "AI Models Ready"}
            </Badge>
            <Badge variant={isStreaming ? "success" : "default"}>
              {isStreaming ? "Camera Active" : "Camera Offline"}
            </Badge>
          </div>

          <div className="relative aspect-video rounded-2xl bg-navy-900 border border-slate-800 overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${isStreaming ? "opacity-100" : "opacity-0"}`}
            />
            {!isStreaming && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500">
                <Camera className="h-12 w-12 mb-2" />
                <span className="text-xs">Camera inactive</span>
              </div>
            )}
          </div>

          {matchResult && (
            <div
              className={`p-4 rounded-xl border flex items-center gap-3 ${
                matchResult.matched
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-300"
              }`}
            >
              {matchResult.matched ? (
                <CheckCircle2 className="h-5 w-5 shrink-0" />
              ) : (
                <AlertTriangle className="h-5 w-5 shrink-0" />
              )}
              <div className="text-sm">
                {matchResult.matched
                  ? `Matched: ${matchResult.name} (${matchResult.confidence}% similarity)`
                  : `Unmatched face (${matchResult.confidence ?? 0}% best similarity)`}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            {!isStreaming ? (
              <Button onClick={startCamera} className="flex-1">
                <Camera className="h-4 w-4" />
                Start Camera
              </Button>
            ) : (
              <>
                <Button
                  onClick={handleVerify}
                  loading={verifying}
                  disabled={!isModelLoaded}
                  className="flex-1"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Verify Face
                </Button>
                <Button onClick={stopCamera} variant="danger">
                  <CameraOff className="h-4 w-4" />
                  Stop
                </Button>
              </>
            )}
          </div>

          <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-sm">
            <Link
              href={user ? "/dashboard" : "/login"}
              className="inline-flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300"
            >
              <ArrowLeft className="h-4 w-4" />
              {user ? "Return to Dashboard" : "Back to Sign In"}
            </Link>
            {user && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  stopCamera();
                  router.push("/dashboard");
                }}
              >
                Skip to Dashboard
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
