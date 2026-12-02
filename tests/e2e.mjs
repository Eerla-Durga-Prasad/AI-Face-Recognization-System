import { chromium } from "playwright-core";
import { spawn } from "child_process";
import assert from "assert";

const PORT = 3005;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const VIEWPORTS = [320, 360, 375, 390, 414, 768, 1024, 1280, 1440, 1920];

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Server did not respond within ${timeoutMs}ms`);
}

async function run() {
  console.log("Starting Next.js production server on port", PORT);
  const server = spawn(
    process.execPath,
    ["./node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
    }
  );

  server.stdout.on("data", (d) => process.stdout.write(`[next] ${d}`));
  server.stderr.on("data", (d) => process.stderr.write(`[next-err] ${d}`));

  try {
    await waitForServer(`${BASE_URL}/`);
    console.log("Server ready. Testing API security & endpoints...");

    // 1. Protected API routes must return 401 when unauthenticated
    const protectedEndpoints = [
      ["GET", "/api/dashboard"],
      ["GET", "/api/students"],
      ["POST", "/api/students"],
      ["GET", "/api/face-samples"],
      ["POST", "/api/register-face"],
      ["POST", "/api/recognize-face"],
      ["GET", "/api/mark-attendance"],
      ["POST", "/api/mark-attendance"],
      ["GET", "/api/sessions"],
      ["GET", "/api/analytics"],
      ["GET", "/api/reports"],
      ["GET", "/api/departments"],
      ["GET", "/api/subjects"],
      ["GET", "/api/classes"],
      ["GET", "/api/settings"],
      ["GET", "/api/notifications"],
      ["GET", "/api/profile"],
      ["GET", "/api/users"],
    ];

    for (const [method, path] of protectedEndpoints) {
      const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: method === "POST" ? { "Content-Type": "application/json" } : {},
        body: method === "POST" ? "{}" : undefined,
      });
      assert.strictEqual(
        res.status,
        401,
        `Expected 401 for unauthenticated ${method} ${path}, got ${res.status}`
      );
    }
    console.log(`Verified ${protectedEndpoints.length} protected endpoints return 401.`);

    // 2. Public stats, auth config, validation, & local model assets
    const authCfg = await fetch(`${BASE_URL}/api/auth/config`);
    assert.strictEqual(authCfg.status, 200);
    const authCfgJson = await authCfg.json();
    assert.strictEqual(authCfgJson.configured, true, "Supabase public runtime config must be configured");
    assert(authCfgJson.url.includes("supabase.co"), "Expected valid Supabase URL");

    const badSignup = await fetch(`${BASE_URL}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Test User",
        email: "not-an-email",
        password: "Password123",
        confirmPassword: "Password123",
      }),
    });
    assert.strictEqual(badSignup.status, 400);

    const pubStats = await fetch(`${BASE_URL}/api/public-stats`);
    assert.strictEqual(pubStats.status, 200);
    const pubJson = await pubStats.json();
    assert.strictEqual(pubJson.success, true);

    const badReset = await fetch(`${BASE_URL}/api/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email" }),
    });
    assert.strictEqual(badReset.status, 400);

    for (const m of [
      "tiny_face_detector_model-weights_manifest.json",
      "face_landmark_68_model-weights_manifest.json",
      "face_recognition_model-weights_manifest.json",
    ]) {
      const res = await fetch(`${BASE_URL}/models/${m}`);
      assert.strictEqual(res.status, 200, `Model asset /models/${m} failed`);
    }
    console.log("Verified public stats, validation, and local model HTTP serving.");

    // 3. Browser E2E + Responsiveness across 10 viewports
    const browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: [
        "--no-sandbox",
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
      ],
    });

    try {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
      });
      const page = await context.newPage();

      const consoleErrors = [];
      const pageErrors = [];
      const failedResponses = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      page.on("response", (res) => {
        if (res.status() >= 400) {
          failedResponses.push(`${res.status()} ${res.url()}`);
        }
      });
      page.on("pageerror", (err) => {
        pageErrors.push(err.message);
      });

      // Public pages & overflow checks across all 10 viewports
      const publicPages = [
        "/",
        "/scanner",
        "/login",
        "/register",
        "/forgot-password",
        "/reset-password",
        "/privacy",
        "/terms",
      ];

      for (const route of publicPages) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
        for (const width of VIEWPORTS) {
          await page.setViewportSize({ width, height: 800 });
          await page.waitForTimeout(80);
          const overflow = await page.evaluate(() => {
            return (
              document.documentElement.scrollWidth >
              document.documentElement.clientWidth
            );
          });
          assert.strictEqual(
            overflow,
            false,
            `Horizontal overflow detected on ${route} at width ${width}px`
          );
        }
      }
      console.log(
        `Verified 0 horizontal overflow across ${publicPages.length} pages x ${VIEWPORTS.length} viewports.`
      );

      // Mobile menu interaction at 375px
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "Open menu" }).waitFor({ state: "visible", timeout: 10000 });
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.getByRole("link", { name: "Features" }).first().waitFor({ state: "visible" });
      await page.getByRole("button", { name: "Close menu" }).click();
      console.log("Verified mobile hamburger drawer open/close at 375px.");

      // Verify Landing Page content rules (no fake stats or placeholder contact)
      const bodyText = await page.locator("body").innerText();
      assert(!bodyText.includes("10K+"), "Fake 10K+ stat must not appear");
      assert(!bodyText.includes("99.2%"), "Unverified 99.2% stat must not appear");
      assert(!bodyText.includes("+1 234 567 890"), "Placeholder phone must not appear");
      assert(!bodyText.includes("info@facetrack.ai"), "Placeholder email must not appear");

      // Homepage Live Scanner Interface Preview -> clickable navigation to /scanner + real webcam & TinyFaceDetector
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByRole("link", { name: "Open Live Face Recognition Scanner" }).click();
      await page.waitForURL(/\/scanner/, { timeout: 10000 });
      await page.getByText("TinyFaceDetector Ready").waitFor({ state: "visible", timeout: 15000 });
      await page.getByRole("button", { name: "Start Camera" }).click();
      await page.getByRole("button", { name: "Start Scanner" }).waitFor({ state: "visible", timeout: 10000 });
      await page.getByRole("button", { name: "Start Scanner" }).click();
      await page.getByRole("button", { name: "Stop Scanner" }).waitFor({ state: "visible", timeout: 10000 });
      await page
        .getByText(/No Face Detected|Multiple Faces Detected|Low Quality|Face Detected|Matched:/i)
        .first()
        .waitFor({ state: "visible", timeout: 25000 });
      await page.getByRole("button", { name: "Stop Scanner" }).click();
      await page.getByRole("button", { name: "Turn Off Camera" }).click();
      console.log("Verified Live Scanner Interface Preview click -> /scanner webcam & TinyFaceDetector genuine detection.");

      // Login form client validation
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
      await page.getByPlaceholder("you@institution.edu").fill("bad-email");
      await page.getByRole("button", { name: "Sign In" }).click();
      await page.getByText("Please enter a valid email address.").waitFor({ state: "visible" });

      // Register form validation (password mismatch)
      await page.goto(`${BASE_URL}/register`, { waitUntil: "networkidle" });
      await page.getByPlaceholder("John Doe").fill("Test User");
      await page.getByPlaceholder("you@institution.edu").fill("test@example.edu");
      await page.getByPlaceholder("Min 8 chars (letters & numbers)").fill("Pass1234");
      await page.getByPlaceholder("Re-enter your password").fill("Different1234");
      await page.getByRole("button", { name: "Create Account" }).click();
      await page.getByText("Passwords do not match.").waitFor({ state: "visible" });
      console.log("Verified login and register client validation.");

      // Protected route redirect enforcement
      const protectedRoutes = [
        "/dashboard",
        "/students",
        "/students/register",
        "/face-recognition",
        "/attendance",
        "/analytics",
        "/reports",
        "/departments",
        "/settings",
        "/profile",
        "/help",
      ];
      for (const route of protectedRoutes) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
        await page.waitForURL((u) => u.pathname === "/login", { timeout: 5000 });
      }
      console.log(`Verified ${protectedRoutes.length} protected routes redirect unauthenticated users to /login.`);

      assert.strictEqual(
        pageErrors.length,
        0,
        `Uncaught page errors found: ${pageErrors.join("; ")}`
      );
      assert.strictEqual(
        consoleErrors.length,
        0,
        `Browser console errors found: ${consoleErrors.join("; ")} | HTTP >=400: ${failedResponses.join("; ")}`
      );
      console.log("Verified ZERO browser console errors and ZERO uncaught page errors.");

      // Live Supabase Auth negative test (expected 400 Invalid login credentials & signup Supabase round-trip)
      await page.goto(`${BASE_URL}/register`, { waitUntil: "domcontentloaded" });
      await page.getByPlaceholder("John Doe").fill("Signup Probe");
      await page.getByPlaceholder("you@institution.edu").fill("test@invalid.local");
      await page.getByPlaceholder("Min 8 chars (letters & numbers)").fill("Pass1234");
      await page.getByPlaceholder("Re-enter your password").fill("Pass1234");
      await page.getByRole("button", { name: "Create Account" }).click();
      await page.getByText(/please enter a valid email address/i).waitFor({ state: "visible", timeout: 20000 });
      console.log("Verified live /api/auth/signup -> Supabase Auth round-trip (no Failed to fetch).");

      await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
      const emailInput = page.getByPlaceholder("you@institution.edu");
      await emailInput.waitFor({ state: "visible", timeout: 10000 });
      await emailInput.fill("nonexistent.verify@example.com");
      await page.getByPlaceholder("Enter your password").fill("WrongPass123!");
      await page.getByRole("button", { name: "Sign In" }).click();
      try {
        await page.getByText(/invalid login credentials|rate limit|too many/i).waitFor({ state: "visible", timeout: 20000 });
      } catch (err) {
        console.log("Login page body after submit:", await page.locator("body").innerText());
        throw err;
      }
      console.log("Verified live Supabase Auth invalid credentials rejection.");
    } finally {
      await browser.close();
    }
  } finally {
    server.kill("SIGTERM");
  }
}

run().catch((err) => {
  console.error("E2E verification failed:", err);
  process.exit(1);
});
