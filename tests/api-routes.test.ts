import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { encodeDescriptorToByteaHex } from "../src/lib/biometrics";

const mockRequireAuth = vi.fn();

vi.mock("@/lib/auth-server", () => ({
  requireAuth: (...args: any[]) => mockRequireAuth(...args),
}));

vi.mock("@/lib/supabase-server", () => ({
  isServiceRoleConfigured: () => false,
  getServiceRoleClient: () => {
    throw new Error("not configured");
  },
  getAnonServerClient: () => ({}),
  getUserScopedClient: () => ({}),
}));

function makeQueryMock(resultMap: Record<string, any>) {
  return {
    from(table: string) {
      const cfg = resultMap[table] || {};
      const state: any = { table, action: "select", filters: [] };

      const chain: any = {
        select: () => chain,
        insert: (rows: any) => {
          state.action = "insert";
          state.rows = rows;
          return chain;
        },
        update: (vals: any) => {
          state.action = "update";
          state.vals = vals;
          return chain;
        },
        delete: () => {
          state.action = "delete";
          return chain;
        },
        upsert: (vals: any) => {
          state.action = "upsert";
          state.vals = vals;
          return chain;
        },
        eq: (col: string, val: any) => {
          state.filters.push({ col, val });
          return chain;
        },
        neq: () => chain,
        in: () => chain,
        is: () => chain,
        ilike: () => chain,
        or: () => chain,
        gte: () => chain,
        lte: () => chain,
        order: () => chain,
        limit: () => chain,
        single: async () => {
          const fn = cfg[state.action] || cfg.single;
          return fn ? fn(state) : { data: null, error: null };
        },
        maybeSingle: async () => {
          const fn = cfg.maybeSingle || cfg[state.action];
          return fn ? fn(state) : { data: null, error: null };
        },
        then: (resolve: any, reject: any) => {
          const fn = cfg[state.action] || cfg.list;
          const out = fn ? fn(state) : { data: [], error: null };
          return Promise.resolve(out).then(resolve, reject);
        },
      };

      return chain;
    },
  };
}

describe("API route authorization, validation, and duplicate prevention", () => {
  beforeEach(() => {
    mockRequireAuth.mockReset();
  });

  it("blocks student role from creating students (403 Forbidden)", async () => {
    mockRequireAuth.mockImplementation(async (_req: any, allowed?: string[]) => {
      if (allowed && !allowed.includes("student")) {
        return {
          errorResponse: new Response(
            JSON.stringify({ error: "Forbidden" }),
            { status: 403 }
          ),
        };
      }
      return { auth: { profile: { role: "student" } } };
    });

    const { POST } = await import("../src/app/api/students/route");
    const req = new NextRequest("http://localhost/api/students", {
      method: "POST",
      body: JSON.stringify({ fullName: "Test", rollNumber: "R1" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it("prevents duplicate roll_number when registering a student (409 Conflict)", async () => {
    const db = makeQueryMock({
      students: {
        maybeSingle: () => ({ data: { id: "existing-student" }, error: null }),
      },
    });
    mockRequireAuth.mockResolvedValue({
      auth: {
        user: { id: "admin-1" },
        profile: { id: "admin-1", role: "admin", full_name: "Admin" },
        db,
        serviceDb: null,
      },
    });

    const { POST } = await import("../src/app/api/students/route");
    const req = new NextRequest("http://localhost/api/students", {
      method: "POST",
      body: JSON.stringify({
        fullName: "Alice",
        rollNumber: "CS2026001",
        year: 1,
        semester: 1,
        section: "A",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(409);
  });

  it("rejects face recognition attendance below confidence threshold (422)", async () => {
    const db = makeQueryMock({
      settings: {
        list: () => ({
          data: [{ key: "attendance_confidence_threshold", value: { value: 0.7 } }],
          error: null,
        }),
      },
    });
    mockRequireAuth.mockResolvedValue({
      auth: {
        user: { id: "teacher-1" },
        profile: { id: "teacher-1", role: "teacher", full_name: "Teacher" },
        db,
        serviceDb: null,
      },
    });

    const { POST } = await import("../src/app/api/mark-attendance/route");
    const req = new NextRequest("http://localhost/api/mark-attendance", {
      method: "POST",
      body: JSON.stringify({
        studentId: "stu-1",
        status: "present",
        recognitionMethod: "face_recognition",
        confidence: 12,
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(422);
  });

  it("prevents duplicate attendance in the same session/date (409 Conflict)", async () => {
    const db = makeQueryMock({
      settings: { list: () => ({ data: [], error: null }) },
      students: {
        maybeSingle: () => ({
          data: {
            id: "stu-1",
            user_id: null,
            roll_number: "CS001",
            department_id: "dept-1",
            class_id: "cls-1",
            year: 1,
            semester: 1,
            section: "A",
            face_registered: true,
            biometric_consent: true,
            enrollment_status: "active",
          },
          error: null,
        }),
      },
      subjects: { list: () => ({ data: [{ id: "sub-1", department_id: "dept-1" }], error: null }) },
      classes: {
        list: () => ({
          data: [{ id: "cls-1", department_id: "dept-1", teacher_id: "teacher-1" }],
          error: null,
        }),
      },
      attendance: {
        maybeSingle: () => ({ data: { id: "att-existing" }, error: null }),
      },
    });

    mockRequireAuth.mockResolvedValue({
      auth: {
        user: { id: "teacher-1" },
        profile: { id: "teacher-1", role: "teacher", full_name: "Teacher" },
        db,
        serviceDb: null,
      },
    });

    const { POST } = await import("../src/app/api/mark-attendance/route");
    const req = new NextRequest("http://localhost/api/mark-attendance", {
      method: "POST",
      body: JSON.stringify({
        studentId: "stu-1",
        subjectId: "sub-1",
        classId: "cls-1",
        date: "2026-12-02",
        status: "present",
        recognitionMethod: "face_recognition",
        confidence: 78,
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(409);
  });

  it("matches enrolled student descriptor and rejects unknown faces", async () => {
    const enrolledDesc = Array.from({ length: 128 }, (_, i) => Math.cos(i * 0.1) * 0.35);
    const unknownDesc = Array.from({ length: 128 }, (_, i) => -Math.cos(i * 0.1) * 0.35);
    const hex = encodeDescriptorToByteaHex(enrolledDesc);

    const db = makeQueryMock({
      settings: { list: () => ({ data: [], error: null }) },
      students: {
        list: () => ({
          data: [
            {
              id: "stu-1",
              roll_number: "CS001",
              department_id: "dept-1",
              class_id: "cls-1",
              year: 2,
              semester: 4,
              section: "A",
              face_registered: true,
              face_embedding: hex,
              profiles: { full_name: "Alice Johnson", email: "alice@college.edu" },
              departments: { id: "dept-1", name: "Computer Science", code: "CSE" },
            },
          ],
          error: null,
        }),
      },
      attendance: { maybeSingle: () => ({ data: null, error: null }) },
    });

    mockRequireAuth.mockResolvedValue({
      auth: {
        user: { id: "admin-1" },
        profile: { id: "admin-1", role: "admin", full_name: "Admin" },
        db,
        serviceDb: null,
      },
    });

    const { POST } = await import("../src/app/api/recognize-face/route");

    const matchRes = await POST(
      new NextRequest("http://localhost/api/recognize-face", {
        method: "POST",
        body: JSON.stringify({ descriptor: enrolledDesc }),
      })
    );
    const matchJson = await matchRes.json();
    expect(matchRes.status).toBe(200);
    expect(matchJson.matched).toBe(true);
    expect(matchJson.student.displayName).toBe("Alice Johnson");

    const unknownRes = await POST(
      new NextRequest("http://localhost/api/recognize-face", {
        method: "POST",
        body: JSON.stringify({ descriptor: unknownDesc }),
      })
    );
    const unknownJson = await unknownRes.json();
    expect(unknownRes.status).toBe(200);
    expect(unknownJson.matched).toBe(false);
  });

  it("blocks teacher from permanent student deletion (403) while allowing deactivation", async () => {
    const db = makeQueryMock({
      face_samples: { delete: () => ({ error: null }) },
      students: { update: () => ({ error: null }) },
    });
    mockRequireAuth.mockResolvedValue({
      auth: {
        user: { id: "teacher-1" },
        profile: { id: "teacher-1", role: "teacher", full_name: "Teacher" },
        db,
        serviceDb: null,
      },
    });

    const { DELETE } = await import("../src/app/api/students/route");
    const permRes = await DELETE(
      new NextRequest("http://localhost/api/students?id=stu-1&mode=permanent", {
        method: "DELETE",
      })
    );
    expect(permRes.status).toBe(403);

    const deactRes = await DELETE(
      new NextRequest("http://localhost/api/students?id=stu-1&mode=deactivate", {
        method: "DELETE",
      })
    );
    expect(deactRes.status).toBe(200);
  });

  it("requires explicit biometric consent and allows student self-enrollment without exposing embeddings", async () => {
    const desc = Array.from({ length: 128 }, (_, i) => Math.sin(i * 0.2) * 0.4);
    const db = makeQueryMock({
      students: {
        maybeSingle: () => ({
          data: {
            id: "stu-self",
            user_id: "student-1",
            roll_number: "CS101",
            registration_number: "REG101",
            face_registered: true,
            biometric_consent: true,
            departments: { id: "d1", name: "CSE", code: "CSE" },
            classes: { id: "c1", name: "CSE-A", section: "A", teacher_id: "teacher-1" },
          },
          error: null,
        }),
        update: () => ({ error: null }),
      },
      face_samples: {
        delete: () => ({ error: null }),
        insert: () => ({ error: null }),
        list: () => ({ data: [], count: 1, error: null }),
      },
      notifications: { insert: () => ({ error: null }) },
    });

    mockRequireAuth.mockResolvedValue({
      auth: {
        user: { id: "student-1", email: "student@college.edu" },
        profile: { id: "student-1", role: "student", full_name: "Student One" },
        db,
        serviceDb: null,
      },
    });

    const { GET, POST } = await import("../src/app/api/register-face/route");

    const noConsentRes = await POST(
      new NextRequest("http://localhost/api/register-face", {
        method: "POST",
        body: JSON.stringify({ biometricConsent: false, descriptors: [desc] }),
      })
    );
    expect(noConsentRes.status).toBe(400);

    const okRes = await POST(
      new NextRequest("http://localhost/api/register-face", {
        method: "POST",
        body: JSON.stringify({ biometricConsent: true, descriptors: [desc] }),
      })
    );
    expect(okRes.status).toBe(200);

    const statusRes = await GET(new NextRequest("http://localhost/api/register-face"));
    const statusJson = await statusRes.json();
    expect(statusRes.status).toBe(200);
    expect(statusJson.linked).toBe(true);
    expect(statusJson.student.registrationNumber).toBe("REG101");
    expect(statusJson.student.face_embedding).toBeUndefined();
  });

  it("blocks students from /api/face-samples GET and allows self biometric deletion", async () => {
    mockRequireAuth.mockImplementation(async (_req: any, allowed?: string[]) => {
      if (allowed && !allowed.includes("student")) {
        return {
          errorResponse: new Response(JSON.stringify({ error: "Forbidden" }), {
            status: 403,
          }),
        };
      }
      return {
        auth: {
          user: { id: "student-1", email: "student@college.edu" },
          profile: { id: "student-1", role: "student", full_name: "Student One" },
          db: makeQueryMock({
            students: {
              maybeSingle: () => ({ data: { id: "stu-self", user_id: "student-1" }, error: null }),
              update: () => ({ error: null }),
            },
            face_samples: { delete: () => ({ error: null }) },
            notifications: { insert: () => ({ error: null }) },
          }),
          serviceDb: null,
        },
      };
    });

    const { GET, DELETE } = await import("../src/app/api/face-samples/route");
    const getRes = await GET(new NextRequest("http://localhost/api/face-samples"));
    expect(getRes.status).toBe(403);

    const delRes = await DELETE(new NextRequest("http://localhost/api/face-samples", { method: "DELETE" }));
    expect(delRes.status).toBe(200);
  });

  it("rejects attendance on inactive/completed sessions and unassigned teacher classes", async () => {
    const dbCompletedSess = makeQueryMock({
      settings: { list: () => ({ data: [], error: null }) },
      attendance_sessions: {
        maybeSingle: () => ({
          data: { id: "sess-done", status: "completed", class_id: "cls-1", teacher_id: "teacher-1" },
          error: null,
        }),
      },
    });
    mockRequireAuth.mockResolvedValue({
      auth: {
        user: { id: "teacher-1" },
        profile: { id: "teacher-1", role: "teacher", full_name: "Teacher" },
        db: dbCompletedSess,
        serviceDb: null,
      },
    });

    const { POST } = await import("../src/app/api/mark-attendance/route");
    const doneRes = await POST(
      new NextRequest("http://localhost/api/mark-attendance", {
        method: "POST",
        body: JSON.stringify({
          studentId: "stu-1",
          sessionId: "sess-done",
          status: "present",
          recognitionMethod: "manual",
        }),
      })
    );
    expect(doneRes.status).toBe(409);

    const dbOtherClass = makeQueryMock({
      settings: { list: () => ({ data: [], error: null }) },
      students: {
        maybeSingle: () => ({
          data: {
            id: "stu-other",
            user_id: null,
            roll_number: "CS999",
            department_id: "dept-1",
            class_id: "cls-other",
            year: 1,
            semester: 1,
            section: "B",
            face_registered: true,
            biometric_consent: true,
            enrollment_status: "active",
          },
          error: null,
        }),
      },
      subjects: { list: () => ({ data: [{ id: "sub-1", department_id: "dept-1" }], error: null }) },
      classes: { list: () => ({ data: [{ id: "cls-mine" }], error: null }) },
    });
    mockRequireAuth.mockResolvedValue({
      auth: {
        user: { id: "teacher-1" },
        profile: { id: "teacher-1", role: "teacher", full_name: "Teacher" },
        db: dbOtherClass,
        serviceDb: null,
      },
    });

    const unassignedRes = await POST(
      new NextRequest("http://localhost/api/mark-attendance", {
        method: "POST",
        body: JSON.stringify({
          studentId: "stu-other",
          classId: "cls-other",
          status: "present",
          recognitionMethod: "manual",
        }),
      })
    );
    expect(unassignedRes.status).toBe(403);
  });
});
