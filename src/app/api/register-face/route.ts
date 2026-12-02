import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  averageDescriptors,
  encodeDescriptorToByteaHex,
  isValidDescriptor,
} from "@/lib/biometrics";
import { isSchemaMissingError } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db, user } = authResult.auth;

    const rate = checkRateLimit(`register-face:${user.id}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many face enrollment requests. Please wait." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const studentId = String(body.studentId || "").trim();
    const biometricConsent = Boolean(body.biometricConsent);
    const photoUrl = typeof body.photoUrl === "string" ? body.photoUrl : null;
    const deviceInfo = String(body.deviceInfo || "web-camera");
    const qualityScores: number[] = Array.isArray(body.qualityScores)
      ? body.qualityScores
      : [];

    const rawDescriptors: unknown[] = Array.isArray(body.descriptors)
      ? body.descriptors
      : body.descriptor
      ? [body.descriptor]
      : [];

    if (!studentId) {
      return NextResponse.json(
        { error: "studentId is required" },
        { status: 400 }
      );
    }
    if (!biometricConsent) {
      return NextResponse.json(
        { error: "Student biometric consent confirmation is required" },
        { status: 400 }
      );
    }

    const validDescriptors = rawDescriptors.filter((d): d is number[] =>
      isValidDescriptor(d)
    );
    if (validDescriptors.length === 0) {
      return NextResponse.json(
        {
          error:
            "At least one valid 128-d face descriptor is required. Ensure a single face is clearly visible.",
        },
        { status: 400 }
      );
    }

    // Verify student exists
    const { data: student, error: studentErr } = await db
      .from("students")
      .select("id, user_id")
      .eq("id", studentId)
      .maybeSingle();

    if (studentErr || !student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const averaged = averageDescriptors(validDescriptors);
    const avgHex = encodeDescriptorToByteaHex(averaged);
    const nowIso = new Date().toISOString();

    // Replace existing face_samples if replaceExisting is true
    if (body.replaceExisting !== false) {
      await db.from("face_samples").delete().eq("student_id", studentId);
    }

    const sampleRows = validDescriptors.map((desc, idx) => ({
      student_id: studentId,
      embedding: encodeDescriptorToByteaHex(desc),
      quality_score: Number(qualityScores[idx] ?? 0.9),
      is_blurry: false,
      is_multi_face: false,
      is_no_face: false,
      device_info: deviceInfo,
    }));

    const { error: sampleInsertErr } = await db
      .from("face_samples")
      .insert(sampleRows);
    if (sampleInsertErr) throw sampleInsertErr;

    const extUpdates: Record<string, unknown> = {
      face_registered: true,
      face_embedding: avgHex,
      face_embedding_updated_at: nowIso,
      biometric_consent: true,
      biometric_consent_at: nowIso,
    };
    if (photoUrl && photoUrl.length <= 600_000) {
      extUpdates.photo_url = photoUrl;
    }

    const { error: updateErr } = await db
      .from("students")
      .update(extUpdates)
      .eq("id", studentId);

    if (updateErr && isSchemaMissingError(updateErr)) {
      const { error: fallbackErr } = await db
        .from("students")
        .update({
          face_registered: true,
          face_embedding: avgHex,
          face_embedding_updated_at: nowIso,
        })
        .eq("id", studentId);
      if (fallbackErr) throw fallbackErr;
    } else if (updateErr) {
      throw updateErr;
    }

    return NextResponse.json({
      success: true,
      message: `Enrolled ${validDescriptors.length} face sample(s) successfully`,
      samplesSaved: validDescriptors.length,
    });
  } catch (error: any) {
    console.error("Error registering face:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to register face samples" },
      { status: 500 }
    );
  }
}
