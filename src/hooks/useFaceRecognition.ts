"use client";

import { useState, useEffect, useCallback } from "react";
import * as faceapi from "face-api.js";
import { distanceToConfidence } from "@/lib/biometrics";

export interface FaceDetectionResult {
  status: "ok" | "no_face" | "multi_face" | "low_quality" | "not_ready";
  message?: string;
  faceCount: number;
  detection?: faceapi.FaceDetection;
  descriptor?: Float32Array;
  landmarks?: faceapi.FaceLandmarks68;
  qualityScore?: number;
  box?: { x: number; y: number; width: number; height: number };
}

export interface RecognitionMatch {
  studentId: string;
  displayName: string;
  rollNumber: string;
  departmentName?: string;
  distance: number;
  confidence: number;
}

let sharedModelLoadPromise: Promise<void> | null = null;
let sharedModelsLoaded = false;

async function loadFaceApiModelsOnce(): Promise<void> {
  if (sharedModelsLoaded) return;
  if (sharedModelLoadPromise) return sharedModelLoadPromise;

  sharedModelLoadPromise = (async () => {
    const modelSources = [
      "/models",
      "https://unpkg.com/@vladmandic/face-api/model",
      "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model",
    ];

    let lastError: unknown = null;
    for (const uri of modelSources) {
      try {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(uri),
          faceapi.nets.faceLandmark68Net.loadFromUri(uri),
          faceapi.nets.faceRecognitionNet.loadFromUri(uri),
        ]);
        sharedModelsLoaded = true;
        return;
      } catch (err) {
        lastError = err;
        console.warn(`Failed loading face-api models from ${uri}, trying next source...`);
      }
    }

    sharedModelLoadPromise = null;
    throw lastError || new Error("Unable to load face recognition models");
  })();

  return sharedModelLoadPromise;
}

/**
 * Computes average luma brightness of the face ROI or whole input frame (0-255)
 * to warn users if lighting is too dark/overexposed.
 */
function checkFrameBrightness(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): number {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 48;
    const ctx = canvas.getContext("2d");
    if (!ctx) return 128;
    ctx.drawImage(input, 0, 0, 64, 48);
    const data = ctx.getImageData(0, 0, 64, 48).data;
    let total = 0;
    for (let i = 0; i < data.length; i += 4) {
      total += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    return total / (64 * 48);
  } catch {
    return 128;
  }
}

export function useFaceRecognition() {
  const [isModelLoaded, setIsModelLoaded] = useState(sharedModelsLoaded);
  const [loading, setLoading] = useState(!sharedModelsLoaded);
  const [error, setError] = useState<string | null>(null);

  const initModels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await loadFaceApiModelsOnce();
      setIsModelLoaded(true);
    } catch (err: any) {
      console.error("Error loading face-api models:", err);
      setError(
        err?.message ||
          "Failed to load AI face recognition models. Check network or model assets."
      );
      setIsModelLoaded(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    initModels();
  }, [initModels]);

  const analyzeFace = useCallback(
    async (
      input: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
    ): Promise<FaceDetectionResult> => {
      if (!sharedModelsLoaded) {
        return {
          status: "not_ready",
          message: "Face recognition models are still loading",
          faceCount: 0,
        };
      }

      if (
        input instanceof HTMLVideoElement &&
        (input.readyState < 2 || input.videoWidth === 0 || input.videoHeight === 0)
      ) {
        return {
          status: "not_ready",
          message: "Waiting for camera video stream...",
          faceCount: 0,
        };
      }

      try {
        const options = new faceapi.TinyFaceDetectorOptions({
          inputSize: 320,
          scoreThreshold: 0.45,
        });

        const detections = await faceapi
          .detectAllFaces(input, options)
          .withFaceLandmarks()
          .withFaceDescriptors();

        if (!detections || detections.length === 0) {
          return {
            status: "no_face",
            message: "No face detected. Position face clearly inside the frame.",
            faceCount: 0,
          };
        }

        if (detections.length > 1) {
          return {
            status: "multi_face",
            message: `Multiple faces detected (${detections.length}). Only one person should be in frame.`,
            faceCount: detections.length,
            box: detections[0].detection.box,
          };
        }

        const single = detections[0];
        const score = single.detection.score;
        const box = single.detection.box;
        const brightness = checkFrameBrightness(input);

        if (score < 0.55 || box.width < 60 || box.height < 60) {
          return {
            status: "low_quality",
            message: "Face is too small or unclear. Move closer and look straight ahead.",
            faceCount: 1,
            detection: single.detection,
            box: { x: box.x, y: box.y, width: box.width, height: box.height },
            qualityScore: score,
          };
        }

        if (brightness < 35) {
          return {
            status: "low_quality",
            message: "Lighting is too dark. Improve ambient lighting before scanning.",
            faceCount: 1,
            detection: single.detection,
            box: { x: box.x, y: box.y, width: box.width, height: box.height },
            qualityScore: score,
          };
        }

        return {
          status: "ok",
          faceCount: 1,
          detection: single.detection,
          descriptor: single.descriptor,
          landmarks: single.landmarks,
          qualityScore: Number(score.toFixed(3)),
          box: { x: box.x, y: box.y, width: box.width, height: box.height },
        };
      } catch (err: any) {
        console.error("Face analysis error:", err);
        return {
          status: "no_face",
          message: err?.message || "Face analysis failed",
          faceCount: 0,
        };
      }
    },
    []
  );

  const matchDescriptorLocally = useCallback(
    (
      probe: Float32Array | number[],
      enrolled: Array<{
        studentId: string;
        displayName: string;
        rollNumber: string;
        departmentName?: string;
        descriptor: number[];
      }>,
      distanceThreshold = 0.52
    ): {
      matched: boolean;
      match: RecognitionMatch | null;
      bestDistance: number | null;
      bestConfidence: number;
    } => {
      if (!enrolled || enrolled.length === 0) {
        return { matched: false, match: null, bestDistance: null, bestConfidence: 0 };
      }

      const probeArr = Array.from(probe);
      let bestItem: (typeof enrolled)[number] | null = null;
      let bestDistance = Infinity;

      for (const candidate of enrolled) {
        if (!candidate.descriptor || candidate.descriptor.length !== 128) continue;
        const distance = faceapi.euclideanDistance(probeArr, candidate.descriptor);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestItem = candidate;
        }
      }

      if (!bestItem || !Number.isFinite(bestDistance)) {
        return { matched: false, match: null, bestDistance: null, bestConfidence: 0 };
      }

      const confidence = distanceToConfidence(bestDistance);
      if (bestDistance < distanceThreshold) {
        return {
          matched: true,
          bestDistance,
          bestConfidence: confidence,
          match: {
            studentId: bestItem.studentId,
            displayName: bestItem.displayName,
            rollNumber: bestItem.rollNumber,
            departmentName: bestItem.departmentName,
            distance: Number(bestDistance.toFixed(4)),
            confidence,
          },
        };
      }

      return {
        matched: false,
        match: null,
        bestDistance: Number(bestDistance.toFixed(4)),
        bestConfidence: confidence,
      };
    },
    []
  );

  return {
    isModelLoaded,
    loading,
    error,
    reloadModels: initModels,
    analyzeFace,
    matchDescriptorLocally,
  };
}
