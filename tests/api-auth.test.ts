import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { extractAccessToken, requireAuth } from "../src/lib/auth-server";
import { isServiceRoleConfigured, getServiceRoleClient } from "../src/lib/supabase-server";

describe("Server authentication and RBAC guards", () => {
  it("detects placeholder SUPABASE_SERVICE_ROLE_KEY safely", () => {
    const prev = process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      process.env.SUPABASE_SERVICE_ROLE_KEY = "your-service-role-key-here";
      expect(isServiceRoleConfigured()).toBe(false);
      expect(() => getServiceRoleClient()).toThrow();
    } finally {
      process.env.SUPABASE_SERVICE_ROLE_KEY = prev;
    }
  });

  it("extracts bearer token cleanly from request headers", () => {
    const req = new NextRequest("http://localhost:3000/api/students", {
      headers: { Authorization: "Bearer test-jwt-token" },
    });
    expect(extractAccessToken(req)).toBe("test-jwt-token");
  });

  it("rejects unauthenticated API requests with 401", async () => {
    const req = new NextRequest("http://localhost:3000/api/students");
    const res = await requireAuth(req, ["admin"]);
    expect("errorResponse" in res).toBe(true);
    if ("errorResponse" in res) {
      expect(res.errorResponse.status).toBe(401);
    }
  });
});
