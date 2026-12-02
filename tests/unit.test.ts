import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import * as faceapi from "face-api.js";
import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  DESCRIPTOR_LENGTH,
  averageDescriptors,
  decodeDescriptorFromBytea,
  distanceToConfidence,
  encodeDescriptorToByteaHex,
  euclideanDistance,
  isValidDescriptor,
} from "../src/lib/biometrics";
import { checkRateLimit } from "../src/lib/rate-limit";
import { getAttendancePercentage } from "../src/lib/utils";

describe("Biometrics descriptor utilities", () => {
  it("validates 128-d non-zero descriptors and rejects invalid inputs", () => {
    const valid = Array.from({ length: DESCRIPTOR_LENGTH }, (_, i) => (i + 1) * 0.001);
    expect(isValidDescriptor(valid)).toBe(true);
    expect(isValidDescriptor([])).toBe(false);
    expect(isValidDescriptor(new Array(128).fill(0))).toBe(false);
    expect(isValidDescriptor(new Array(128).fill(Number.NaN))).toBe(false);
    expect(isValidDescriptor("not-an-array")).toBe(false);
  });

  it("round-trips Float32Array descriptors through Postgres BYTEA hex cleanly", () => {
    const original = Array.from({ length: DESCRIPTOR_LENGTH }, (_, i) =>
      Math.sin(i * 0.15) * 0.4
    );
    const hex = encodeDescriptorToByteaHex(original);
    expect(hex.startsWith("\\x")).toBe(true);
    expect(hex.length).toBe(2 + DESCRIPTOR_LENGTH * 8);

    const decoded = decodeDescriptorFromBytea(hex);
    expect(decoded).not.toBeNull();
    expect(decoded?.length).toBe(DESCRIPTOR_LENGTH);

    const dist = euclideanDistance(original, decoded!);
    expect(dist).toBeLessThan(1e-5);
  });

  it("averages multiple descriptors and preserves similarity to source samples", () => {
    const d1 = Array.from({ length: DESCRIPTOR_LENGTH }, (_, i) => 0.1 + i * 0.001);
    const d2 = Array.from({ length: DESCRIPTOR_LENGTH }, (_, i) => 0.12 + i * 0.001);
    const avg = averageDescriptors([d1, d2]);
    expect(avg.length).toBe(DESCRIPTOR_LENGTH);
    expect(euclideanDistance(avg, d1)).toBeLessThan(0.2);
    expect(distanceToConfidence(0)).toBe(100);
    expect(distanceToConfidence(0.45)).toBe(55);
    expect(distanceToConfidence(1.5)).toBe(0);
  });
});

describe("Attendance calculation & rate limiting", () => {
  it("handles zero-session attendance safely and calculates exact percentages", () => {
    expect(getAttendancePercentage(0, 0)).toBe(0);
    expect(getAttendancePercentage(18, 20)).toBe(90);
    expect(getAttendancePercentage(3, 4)).toBe(75);
  });

  it("enforces sliding-window rate limits", () => {
    const key = `test-bucket-${Date.now()}`;
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(false);
  });
});

describe("Local AI model assets & client security", () => {
  it("contains all required face-api.js model files in public/models and loads them", async () => {
    const modelDir = path.join(process.cwd(), "public", "models");
    const expectedFiles = [
      "tiny_face_detector_model-weights_manifest.json",
      "tiny_face_detector_model.bin",
      "face_landmark_68_model-weights_manifest.json",
      "face_landmark_68_model.bin",
      "face_recognition_model-weights_manifest.json",
      "face_recognition_model.bin",
    ];
    for (const f of expectedFiles) {
      expect(fs.existsSync(path.join(modelDir, f))).toBe(true);
    }

    await faceapi.nets.tinyFaceDetector.loadFromDisk(modelDir);
    await faceapi.nets.faceLandmark68Net.loadFromDisk(modelDir);
    await faceapi.nets.faceRecognitionNet.loadFromDisk(modelDir);

    expect(faceapi.nets.tinyFaceDetector.isLoaded).toBe(true);
    expect(faceapi.nets.faceLandmark68Net.isLoaded).toBe(true);
    expect(faceapi.nets.faceRecognitionNet.isLoaded).toBe(true);
  });

  it("never leaks SUPABASE_SERVICE_ROLE_KEY in client source files", () => {
    const checkDirs = ["components", "context", "hooks"];
    for (const d of checkDirs) {
      const fullDir = path.join(process.cwd(), "src", d);
      if (!fs.existsSync(fullDir)) continue;
      for (const file of fs.readdirSync(fullDir, { recursive: true }) as string[]) {
        const p = path.join(fullDir, file);
        if (fs.statSync(p).isFile()) {
          const text = fs.readFileSync(p, "utf8");
          expect(text.includes("SUPABASE_SERVICE_ROLE_KEY")).toBe(false);
        }
      }
    }
  });
});

describe("Report generators (PDF & Excel)", () => {
  it("generates non-empty Excel (.xlsx) and PDF buffers", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Summary");
    ws.addRow(["Student", "Status"]);
    ws.addRow(["Test Student", "present"]);
    const xlsxBuf = await wb.xlsx.writeBuffer();
    expect(xlsxBuf.byteLength).toBeGreaterThan(1000);

    const doc = new jsPDF();
    autoTable(doc, {
      head: [["Student", "Status"]],
      body: [["Test Student", "present"]],
    });
    const pdfBuf = doc.output("arraybuffer");
    expect(pdfBuf.byteLength).toBeGreaterThan(500);
  });
});
