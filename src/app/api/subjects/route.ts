import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const { data, error } = await db
      .from("subjects")
      .select("*, departments(id, name, code)")
      .order("name", { ascending: true });

    if (error) throw error;
    return NextResponse.json({ success: true, data: data || [] });
  } catch (error: any) {
    console.error("Error fetching subjects:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load subjects" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin", "teacher"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const body = await request.json();
    const name = String(body.name || "").trim();
    const code = String(body.code || "").trim().toUpperCase();
    const credits = Number(body.credits ?? 3);

    if (!name || !code) {
      return NextResponse.json(
        { error: "Subject name and code are required" },
        { status: 400 }
      );
    }

    const { data, error } = await db
      .from("subjects")
      .insert([
        {
          name,
          code,
          department_id: body.departmentId || null,
          credits: credits > 0 ? credits : 3,
        },
      ])
      .select("*, departments(id, name, code)")
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: `Subject code "${code}" already exists` },
          { status: 409 }
        );
      }
      throw error;
    }

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error: any) {
    console.error("Error creating subject:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to create subject" },
      { status: 500 }
    );
  }
}
