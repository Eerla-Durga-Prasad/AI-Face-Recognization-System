import { NextResponse } from "next/server";
import {
  getAnonServerClient,
  getServiceRoleClient,
  isServiceRoleConfigured,
} from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const anon = getAnonServerClient();

    // 1. Try non-PII public RPC if migration 001 has been applied
    const { data: rpcData, error: rpcError } = await anon.rpc(
      "get_public_system_stats"
    );

    if (!rpcError && rpcData && typeof rpcData === "object") {
      return NextResponse.json({
        success: true,
        verified: true,
        data: {
          studentsCount: Number(rpcData.students_count ?? 0),
          enrolledFacesCount: Number(rpcData.enrolled_faces_count ?? 0),
          departmentsCount: Number(rpcData.departments_count ?? 0),
          attendanceCount: Number(rpcData.attendance_count ?? 0),
          sessionsCount: Number(rpcData.sessions_count ?? 0),
        },
      });
    }

    // 2. Fallback: aggregate counts via server-only service role if configured
    if (isServiceRoleConfigured()) {
      const service = getServiceRoleClient();
      const [studentsRes, enrolledRes, deptsRes, attRes] = await Promise.all([
        service.from("students").select("id", { count: "exact", head: true }),
        service
          .from("students")
          .select("id", { count: "exact", head: true })
          .eq("face_registered", true),
        service.from("departments").select("id", { count: "exact", head: true }),
        service.from("attendance").select("id", { count: "exact", head: true }),
      ]);

      return NextResponse.json({
        success: true,
        verified: true,
        data: {
          studentsCount: studentsRes.count ?? 0,
          enrolledFacesCount: enrolledRes.count ?? 0,
          departmentsCount: deptsRes.count ?? 0,
          attendanceCount: attRes.count ?? 0,
          sessionsCount: 0,
        },
      });
    }

    // 3. Cannot verify counts without RPC or service role — never fabricate metrics
    return NextResponse.json({
      success: true,
      verified: false,
      data: null,
    });
  } catch (error) {
    console.error("Error fetching public stats:", error);
    return NextResponse.json({
      success: true,
      verified: false,
      data: null,
    });
  }
}
