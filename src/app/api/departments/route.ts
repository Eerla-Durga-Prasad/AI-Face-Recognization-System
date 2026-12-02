import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth(request);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const { data, error } = await db
      .from("departments")
      .select("*")
      .order("name", { ascending: true });

    if (error) throw error;
    return NextResponse.json({ success: true, data: data || [] });
  } catch (error: any) {
    console.error("Error fetching departments:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load departments" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const body = await request.json();
    const name = String(body.name || "").trim();
    const code = String(body.code || "").trim().toUpperCase();
    const headOfDepartment =
      String(body.headOfDepartment || body.head_of_department || "").trim() || null;

    if (!name || !code) {
      return NextResponse.json(
        { error: "Department name and code are required" },
        { status: 400 }
      );
    }

    const { data, error } = await db
      .from("departments")
      .insert([{ name, code, head_of_department: headOfDepartment }])
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: `Department code "${code}" already exists` },
          { status: 409 }
        );
      }
      throw error;
    }

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error: any) {
    console.error("Error creating department:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to create department" },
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
    const id = body.id;
    if (!id) {
      return NextResponse.json({ error: "Department ID required" }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = String(body.name).trim();
    if (body.code !== undefined) updates.code = String(body.code).trim().toUpperCase();
    if (body.headOfDepartment !== undefined || body.head_of_department !== undefined) {
      updates.head_of_department =
        String(body.headOfDepartment ?? body.head_of_department ?? "").trim() || null;
    }

    const { data, error } = await db
      .from("departments")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("Error updating department:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update department" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const authResult = await requireAuth(request, ["admin"]);
    if ("errorResponse" in authResult) return authResult.errorResponse;
    const { db } = authResult.auth;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Department ID required" }, { status: 400 });
    }

    const { error } = await db.from("departments").delete().eq("id", id);
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting department:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to delete department" },
      { status: 500 }
    );
  }
}
