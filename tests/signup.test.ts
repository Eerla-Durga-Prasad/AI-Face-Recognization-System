import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { classifyAuthError } from "../src/lib/auth-errors";
import { isValidSupabaseConfigValues } from "../src/lib/supabase";

describe("Supabase client & error classification", () => {
  it("rejects empty and placeholder Supabase configuration values", () => {
    expect(isValidSupabaseConfigValues("", "")).toBe(false);
    expect(
      isValidSupabaseConfigValues(
        "https://placeholder.supabase.co",
        "placeholder-anon-key"
      )
    ).toBe(false);
    expect(
      isValidSupabaseConfigValues(
        "https://your-project.supabase.co",
        "your-anon-key-here"
      )
    ).toBe(false);
    expect(
      isValidSupabaseConfigValues("not-a-url", "sb_publishable_valid_key")
    ).toBe(false);
    expect(
      isValidSupabaseConfigValues(
        "https://sgzstehklhgvfxaxsrij.supabase.co",
        "sb_publishable_valid_key"
      )
    ).toBe(true);
  });

  it("classifies network, credential, duplicate, and DB errors without generic Failed to fetch", () => {
    const net = classifyAuthError(new TypeError("Failed to fetch"));
    expect(net.code).toBe("network_error");
    expect(net.message).not.toBe("Failed to fetch");

    const dup = classifyAuthError({ message: "User already registered", status: 400 });
    expect(dup.code).toBe("email_already_registered");
    expect(dup.status).toBe(409);

    const db = classifyAuthError({ message: "Database error saving new user", status: 500 });
    expect(db.code).toBe("database_error");
    expect(db.status).toBe(500);

    const unconfirmed = classifyAuthError({ message: "Email not confirmed", status: 400 });
    expect(unconfirmed.code).toBe("email_verification_required");

    const invalidKey = classifyAuthError({ message: "Invalid API key", status: 401 });
    expect(invalidKey.code).toBe("invalid_api_key");
  });
});

describe("POST /api/auth/signup handler", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("returns 503 with clear message when Supabase env vars are missing/placeholder", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://placeholder.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "placeholder-anon-key";

    try {
      const { POST } = await import("../src/app/api/auth/signup/route");
      const req = new NextRequest("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.1" },
        body: JSON.stringify({
          fullName: "Alice Test",
          email: "alice@college.edu",
          password: "Password123",
          confirmPassword: "Password123",
        }),
      });
      const res = await POST(req);
      const json = await res.json();
      expect(res.status).toBe(503);
      expect(json.code).toBe("supabase_not_configured");
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
    }
  });

  it("validates fields, handles duplicate email, email verification, and auto-confirmed profile sync", async () => {
    const mockSignUp = vi.fn();
    const mockProfileInsert = vi.fn().mockResolvedValue({ error: null });
    const mockProfileMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });

    vi.doMock("@/lib/supabase-server", () => ({
      validateSupabaseServerEnv: () => ({
        ok: true,
        url: "https://example.supabase.co",
        anonKey: "sb_publishable_test_key",
      }),
      isServiceRoleConfigured: () => false,
      getServiceRoleClient: () => {
        throw new Error("not set");
      },
      getAnonServerClient: () => ({
        auth: { signUp: mockSignUp },
      }),
      getUserScopedClient: () => ({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: mockProfileMaybeSingle,
            }),
          }),
          insert: mockProfileInsert,
        }),
      }),
    }));

    const { POST } = await import("../src/app/api/auth/signup/route");

    // 1. Weak password rejected (400)
    const weakRes = await POST(
      new NextRequest("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.2" },
        body: JSON.stringify({
          fullName: "Alice Test",
          email: "alice@college.edu",
          password: "short",
          confirmPassword: "short",
        }),
      })
    );
    expect(weakRes.status).toBe(400);

    // 2. Duplicate confirmed account detected (identities: [] -> 409)
    mockSignUp.mockResolvedValueOnce({
      data: { user: { id: "u1", email: "alice@college.edu", identities: [] }, session: null },
      error: null,
    });
    const dupRes = await POST(
      new NextRequest("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.3" },
        body: JSON.stringify({
          fullName: "Alice Test",
          email: "alice@college.edu",
          password: "Password123",
          confirmPassword: "Password123",
        }),
      })
    );
    expect(dupRes.status).toBe(409);

    // 3. Email verification required (session: null -> 201 requiresEmailVerification: true)
    mockSignUp.mockResolvedValueOnce({
      data: {
        user: { id: "u2", email: "bob@college.edu", identities: [{ id: "id1" }] },
        session: null,
      },
      error: null,
    });
    const verifyRes = await POST(
      new NextRequest("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.4" },
        body: JSON.stringify({
          fullName: "Bob Student",
          email: "bob@college.edu",
          password: "Password123",
          confirmPassword: "Password123",
        }),
      })
    );
    const verifyJson = await verifyRes.json();
    expect(verifyRes.status).toBe(201);
    expect(verifyJson.requiresEmailVerification).toBe(true);

    // 4. Auto-confirmed session syncs profile cleanly without duplicate error
    mockSignUp.mockResolvedValueOnce({
      data: {
        user: { id: "u3", email: "carol@college.edu", identities: [{ id: "id2" }] },
        session: { access_token: "tok-1", refresh_token: "ref-1" },
      },
      error: null,
    });
    const activeRes = await POST(
      new NextRequest("http://localhost:3000/api/auth/signup", {
        method: "POST",
        headers: { "x-forwarded-for": "10.0.0.5" },
        body: JSON.stringify({
          fullName: "Carol Student",
          email: "carol@college.edu",
          password: "Password123",
          confirmPassword: "Password123",
        }),
      })
    );
    const activeJson = await activeRes.json();
    expect(activeRes.status).toBe(201);
    expect(activeJson.requiresEmailVerification).toBe(false);
    expect(activeJson.session?.access_token).toBe("tok-1");
    expect(mockProfileInsert).toHaveBeenCalledTimes(1);
  });
});
