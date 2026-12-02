import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";
import { loadSystemConfig } from "@/lib/db-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const config = await loadSystemConfig(db);
    return NextResponse.json({ success: true, data: config });
  } catch (error) {
    console.error("Error loading settings:", error);
    return NextResponse.json(
      { error: "Failed to load settings" },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const body = await request.json();

    const entries: Array<{ key: string; value: unknown }> = [];
    if (typeof body.systemName === "string") {
      entries.push({
        key: "system_name",
        value: { value: body.systemName.trim() || "FaceTrack AI" },
      });
    }
    if (typeof body.confidenceThreshold === "number") {
      const clamped = Math.max(50, Math.min(98, Math.round(body.confidenceThreshold)));
      entries.push({
        key: "attendance_confidence_threshold",
        value: { value: Number((clamped / 100).toFixed(2)) },
      });
    }
    if (typeof body.recognitionDistanceThreshold === "number") {
      const clamped = Math.max(0.3, Math.min(0.75, body.recognitionDistanceThreshold));
      entries.push({
        key: "recognition_distance_threshold",
        value: { value: Number(clamped.toFixed(2)) },
      });
    }
    if (typeof body.allowLateMark === "boolean") {
      entries.push({
        key: "allow_late_mark",
        value: { value: body.allowLateMark },
      });
    }
    if (typeof body.lateThresholdMinutes === "number") {
      entries.push({
        key: "late_threshold_minutes",
        value: { value: Math.max(1, Math.min(120, Math.round(body.lateThresholdMinutes))) },
      });
    }
    if (typeof body.notificationsEnabled === "boolean") {
      entries.push({
        key: "notifications_enabled",
        value: { value: body.notificationsEnabled },
      });
    }
    if (body.cameraPreferences && typeof body.cameraPreferences === "object") {
      entries.push({
        key: "camera_preferences",
        value: {
          facingMode:
            body.cameraPreferences.facingMode === "environment"
              ? "environment"
              : "user",
          resolution: String(body.cameraPreferences.resolution || "640x480"),
        },
      });
    }

    for (const entry of entries) {
      const { error } = await db
        .from("settings")
        .upsert(
          { key: entry.key, value: entry.value, updated_at: new Date().toISOString() },
          { onConflict: "key" }
        );
      if (error) throw error;
    }

    const updated = await loadSystemConfig(db);
    return NextResponse.json({
      success: true,
      message: "Settings updated successfully",
      data: updated,
    });
  } catch (error: any) {
    console.error("Error saving settings:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to save settings" },
      { status: 500 }
    );
  }
}
