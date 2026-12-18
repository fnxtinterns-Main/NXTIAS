// @ts-check
const { test, expect } = require("@playwright/test");
const { generateSync } = require("otplib");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const E2E_DB_PATH = path.resolve(__dirname, "..", "..", "backend", "data", "pw_e2e.sqlite3");
const ADMIN_PATH = "/pw-admin-login";
const ADMIN_PASS = "PwAdminStrong!2026";

async function browserLogin(page, username, password, loginPath = "/login", ip = "198.51.100.5") {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": ip });
  await page.goto(loginPath);
  await page.locator(`form[action="${loginPath}"] input[name="username"]`).first().fill(username);
  await page.locator(`form[action="${loginPath}"] input[name="password"]`).first().fill(password);
  await page.locator(`form[action="${loginPath}"] button[type="submit"]`).first().click();
}

async function registerStudentBrowser(page, uname, ip) {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": ip });
  await page.goto("/login");
  await page.locator("summary", { hasText: /Create Account/i }).click();
  const regForm = page.locator('form[action="/login"]').nth(1);
  await regForm.locator('input[name="full_name"]').fill("Playwright Student");
  await regForm.locator('input[name="username"]').fill(uname);
  await regForm.locator('input[name="email"]').fill(`${uname}@nxtias.in`);
  await regForm.locator('input[name="password"]').fill("PwStudent!2026");
  await regForm.locator('input[name="dpdpa_consent"]').check();
  await regForm.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/verify-otp/);
  const db = new DatabaseSync(E2E_DB_PATH);
  db.prepare("UPDATE users SET email_verified = 1 WHERE username = ?").run(uname);
  db.close();
  await browserLogin(page, uname, "PwStudent!2026", "/login", ip);
}

test.describe("NXT IAS 19-Test Playwright Suite", () => {
  test("TC-01: Homepage, Courses (+18% GST), SEO & Agent endpoints", async ({ page, request }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/NXT IAS/i);
    await expect(page.locator("body")).toContainText("Expert Guidance & Mentoring");
    await page.goto("/courses");
    await expect(page.locator("body")).toContainText("18% GST");
    for (const ep of ["/healthz", "/sitemap.xml", "/robots.txt", "/llms.txt", "/.well-known/mcp/server-card.json"]) {
      expect((await request.get(ep)).status()).toBe(200);
    }
  });

  test("TC-02: Registration honeypot bot trap & 2/min login rate limit", async ({ page, request }) => {
    const loginPage = await request.get("/login", { headers: { "X-Forwarded-For": "198.51.100.11" } });
    const csrf = (await loginPage.text()).match(/name="csrfmiddlewaretoken" value="([^"]+)"/)?.[1] || "";
    const botRes = await request.post("/login", {
      headers: { "X-Forwarded-For": "198.51.100.11" },
      form: {
        csrfmiddlewaretoken: csrf,
        action: "register",
        website: "http://spam-bot.example",
        full_name: "Bot",
        username: "bot_" + Date.now(),
        email: "bot@nxtias.in",
        password: "StrongPassword!2026",
        requested_role: "student",
        dpdpa_consent: "on",
      },
    });
    expect(botRes.status()).toBe(400);

    await browserLogin(page, "nouser_1", "WrongPass!1", "/login", "198.51.100.12");
    await browserLogin(page, "nouser_2", "WrongPass!2", "/login", "198.51.100.12");
    await browserLogin(page, "nouser_3", "WrongPass!3", "/login", "198.51.100.12");
    await expect(page.locator("body")).toContainText(/Please login after some time/i);
  });

  test("TC-03: Student registration, dashboard entry & forgot-password page", async ({ page }) => {
    const uname = "pw_tc03_" + Date.now();
    await registerStudentBrowser(page, uname, "198.51.100.13");
    await expect(page).toHaveURL(/\/student\/dashboard/);
    await page.goto("/forgot-password");
    await expect(page.locator("body")).toContainText(/Reset|Forgot/i);
  });

  test("TC-04: Paid batch lock on /classes & free preview on /current-affairs and /student/tests", async ({ page }) => {
    const uname = "pw_tc04_" + Date.now();
    await registerStudentBrowser(page, uname, "198.51.100.14");
    await page.goto("/classes");
    await expect(page.locator("body")).toContainText(/Classes Locked/i);
    await page.goto("/current-affairs");
    await expect(page).toHaveURL(/\/current-affairs/);
    await page.goto("/student/tests");
    await expect(page.locator("body")).toContainText(/CBT/i);
  });

  test("TC-05: Course enrollment checkout with IAS2026 coupon & +18% GST", async ({ page }) => {
    const uname = "pw_tc05_" + Date.now();
    await registerStudentBrowser(page, uname, "198.51.100.15");
    await page.goto("/courses/gs-foundation-2026-27/enroll?coupon=IAS2026");
    await expect(page.locator("body")).toContainText("18% GST");
    await expect(page.locator("body")).toContainText(/IAS2026/i);
  });

  test("TC-06: Student Prelims CBT tests list, live /take autosave, & Mistake Bank", async ({ page }) => {
    const uname = "pw_tc06_" + Date.now();
    await registerStudentBrowser(page, uname, "198.51.100.16");
    await page.goto("/student/tests");
    await expect(page.locator("body")).toContainText(/Mock Test|CBT/i);
    // Open a real unlocked CBT exam page and verify take_test.js binds, saves to localStorage, and restores on reload
    const takeHref = await page.locator('a[href*="/student/tests/"][href*="/take"]').first().getAttribute("href");
    expect(takeHref).toBeTruthy();
    await page.goto(takeHref);
    await expect(page.locator("#cbt-form[data-cbt-form]")).toBeVisible();
    await expect(page.locator("#cbt-timer")).toBeVisible();
    const firstRadio = page.locator('#cbt-form input[type="radio"]').first();
    if ((await firstRadio.count()) > 0) {
      await firstRadio.check();
      await expect(firstRadio).toBeChecked();
      await page.reload();
      await expect(page.locator('#cbt-form input[type="radio"]').first()).toBeChecked();
    }
    // Verify take_test.js localStorage guard rejects malformed/injected entries
    await page.setContent(`
      <form data-cbt-form data-test-id="999" data-duration-min="30">
        <input type="radio" name="q_1" value="A" />
        <input type="radio" name="q_1" value="B" />
        <input type="radio" name="q_2" value="C" />
        <input type="radio" name="bad][x" value="A" />
      </form>
      <div id="cbt-timer">30:00</div>
    `);
    await page.evaluate(() => {
      localStorage.setItem("nxtias_cbt_999", JSON.stringify({ q_1: "B", q_2: "Z", "bad][x": "A", extra: "C" }));
    });
    await page.addScriptTag({ url: "/static/js/student/take_test.js" });
    await expect(page.locator('input[name="q_1"][value="B"]')).toBeChecked();
    await expect(page.locator('input[name="q_2"][value="C"]')).not.toBeChecked();
    await expect(page.locator('input[name="bad][x"]')).not.toBeChecked();
    await page.goto("/student/mistakes");
    await expect(page.locator("body")).toContainText(/Mistake/i);
  });

  test("TC-07: Student Mains answer submission queues for mentor review", async ({ page }) => {
    const uname = "pw_tc07_" + Date.now();
    await registerStudentBrowser(page, uname, "198.51.100.17");
    await page.goto("/student/mains");
    await page.locator('input[name="topic"]').fill("Playwright Governance Essay");
    await page.locator('textarea[name="essay_text"]').fill("Governance and constitutional accountability in India.");
    await page.getByRole("button", { name: /Submit Answer/i }).click();
    await expect(page.locator("body")).toContainText(/submitted|evaluation/i);
  });

  test("TC-08: Pending Faculty registration blocked from Teacher Deck until Admin approval", async ({ page }) => {
    const facUser = "pw_fac_" + Date.now();
    await page.setExtraHTTPHeaders({ "X-Forwarded-For": "198.51.100.18" });
    await page.goto("/login");
    await page.locator("summary", { hasText: /Create Account/i }).click();
    const regForm = page.locator('form[action="/login"]').nth(1);
    await regForm.locator('input[name="full_name"]').fill("Playwright Faculty");
    await regForm.locator('input[name="username"]').fill(facUser);
    await regForm.locator('input[name="email"]').fill(`${facUser}@nxtias.in`);
    await regForm.locator('input[name="password"]').fill("PwFaculty!2026");
    await regForm.locator('select[name="requested_role"]').selectOption("faculty");
    await regForm.locator('input[name="dpdpa_consent"]').check();
    await regForm.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/verify-otp/);
    const db = new DatabaseSync(E2E_DB_PATH);
    db.prepare("UPDATE users SET email_verified = 1 WHERE username = ?").run(facUser);
    db.close();
    await browserLogin(page, facUser, "PwFaculty!2026", "/login", "198.51.100.18");
    await expect(page.locator("body")).toContainText(/pending Admin approval/i);
  });

  test("TC-09: Teacher Deck routes redirect unauthenticated users cleanly", async ({ page }) => {
    for (const p of ["/teacher/dashboard", "/teacher/go-live", "/teacher/attendance", "/teacher/recordings", "/teacher/notes"]) {
      await page.goto(p);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test("TC-10: Teacher Test Builder & Mains Review routes protected by auth", async ({ page }) => {
    for (const p of ["/teacher/test-builder", "/teacher/mains-review"]) {
      await page.goto(p);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test("TC-11: Hidden Admin login URL & Admin TOTP 2FA enable, challenge & disable", async ({ page }) => {
    await browserLogin(page, "pw_admin", ADMIN_PASS, ADMIN_PATH, "198.51.100.21");
    await expect(page).toHaveURL(/\/manage\/dashboard/);

    await page.goto("/manage/2fa");
    const secret = (await page.locator("code").first().innerText()).trim();
    await page.locator('form[action="/manage/2fa"] input[name="totp_code"]').fill(generateSync({ secret }));
    await page.locator('form[action="/manage/2fa"] button[type="submit"]').click();
    await expect(page.locator("body")).toContainText(/Enabled/i);

    await page.locator('form[action="/logout"] button[type="submit"]').first().click();
    await browserLogin(page, "pw_admin", ADMIN_PASS, ADMIN_PATH, "198.51.100.22");
    await expect(page).toHaveURL(/\/admin-2fa/);
    await page.locator('form[action="/admin-2fa"] input[name="totp_code"]').fill("000000");
    await page.locator('form[action="/admin-2fa"] button[type="submit"]').click();
    await expect(page.locator("body")).toContainText(/Invalid 6-digit/i);
    await page.locator('form[action="/admin-2fa"] input[name="totp_code"]').fill(generateSync({ secret }));
    await page.locator('form[action="/admin-2fa"] button[type="submit"]').click();
    await expect(page).toHaveURL(/\/manage\/dashboard/);

    await page.goto("/manage/2fa");
    await page.locator('form[action="/manage/2fa"] input[name="totp_code"]').fill(generateSync({ secret }));
    await page.locator('form[action="/manage/2fa"] button[type="submit"]').click();
    await expect(page.locator("body")).toContainText(/Not Enabled/i);
  });

  test("TC-12: Admin Courses, Batches, Coupons & Refunds panels load", async ({ page }) => {
    await browserLogin(page, "pw_admin", ADMIN_PASS, ADMIN_PATH, "198.51.100.23");
    for (const p of ["/manage/courses/create", "/manage/batches/create", "/manage/coupons/create", "/manage/refunds/process"]) {
      await page.goto(p);
      await expect(page).toHaveURL(new RegExp(p));
    }
  });

  test("TC-13: Admin Roles, Demo Leads & Audit Logs panels load", async ({ page }) => {
    await browserLogin(page, "pw_admin", ADMIN_PASS, ADMIN_PATH, "198.51.100.24");
    await page.goto("/manage/roles/update");
    await expect(page.locator("body")).toContainText(/pw_admin/i);
    await page.goto("/manage/demo-bookings");
    await expect(page).toHaveURL(/\/manage\/demo-bookings/);
    await page.goto("/manage/audit-logs");
    await expect(page.locator("body")).toContainText(/ADMIN_2FA_ENABLED/i);
  });

  test("TC-14: Cross-deck API RBAC & OAuth token endpoints enforce auth", async ({ request }) => {
    for (const ep of ["/api/deck/student", "/api/deck/teacher", "/api/deck/admin", "/api/auth/admin-stats"]) {
      expect((await request.get(ep)).status()).toBe(401);
    }
    const badTok = await request.post("/oauth/token", { form: { grant_type: "password", username: "pw_admin", password: "wrong" } });
    expect(badTok.status()).toBe(401);
  });

  test("TC-15: /healthz, Helmet security headers, strict CORS & scanner 404 probes", async ({ request }) => {
    const hz = await request.get("/healthz");
    expect(hz.status()).toBe(200);
    expect(hz.headers()["x-content-type-options"]).toBe("nosniff");
    for (const p of ["/.env", "/wp-login.php", "/.git/config", "/wp-admin"]) {
      expect((await request.get(p)).status()).toBe(404);
    }
    const corsRes = await request.get("/healthz", { headers: { Origin: "https://evil-attacker.example" } });
    expect(corsRes.headers()["access-control-allow-origin"]).toBeUndefined();
  });

  test("TC-16: Rapid Contact form submissions blocked after 5 tries in 5 mins", async ({ request }) => {
    const cPage = await request.get("/contact", { headers: { "X-Forwarded-For": "198.51.100.40" } });
    const cCsrf = (await cPage.text()).match(/name="csrfmiddlewaretoken" value="([^"]+)"/)?.[1] || "";
    let lastText = "";
    for (let i = 1; i <= 6; i++) {
      const r = await request.post("/contact", {
        headers: { "X-Forwarded-For": "198.51.100.40" },
        form: { csrfmiddlewaretoken: cCsrf, full_name: "QA Spam", phone: "9876543210", email: "qa@nxtias.in" },
      });
      lastText = await r.text();
    }
    expect(lastText).toContain("Too many requests");
  });

  test("TC-18: Admin rejected on public /login & /manage/dashboard redirects unauthenticated", async ({ page }) => {
    await browserLogin(page, "pw_admin", ADMIN_PASS, "/login", "198.51.100.19");
    await expect(page.locator("body")).toContainText(/Invalid credentials/i);
    await page.goto("/manage/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("TC-17: Admin brute-force 10 failed logins triggers 429 lockout", async ({ request }) => {
    for (let i = 1; i <= 11; i++) {
      const ip = `198.51.100.${80 + i}`;
      const lp = await request.get(ADMIN_PATH, { headers: { "X-Forwarded-For": ip } });
      const csrf = (await lp.text()).match(/name="csrfmiddlewaretoken" value="([^"]+)"/)?.[1] || "";
      const res = await request.post(ADMIN_PATH, {
        headers: { "X-Forwarded-For": ip },
        form: { csrfmiddlewaretoken: csrf, username: "pw_admin", password: `WrongPass!${i}` },
      });
      if (i === 11) expect(res.status()).toBe(429);
    }
  });

  test("TC-19: 52+ char, SQLi (' OR 1=1 --) & <script> payloads handled safely on /login", async ({ page }) => {
    const long52 = "A!1".repeat(20);
    await browserLogin(page, "' OR 1=1 --", long52, "/login", "198.51.100.55");
    await expect(page.locator("body")).toContainText(/Invalid credentials/i);
    await browserLogin(page, "<script>alert(1)</script>", long52, "/login", "198.51.100.55");
    await expect(page.locator("body")).toContainText(/Invalid credentials/i);
  });
});
