// @ts-check
const { test, expect } = require("@playwright/test");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const E2E_DB_PATH = path.resolve(__dirname, "..", "..", "backend", "data", "pw_e2e.sqlite3");

test.describe("Real-Time Email Validation (Login, Registration, OTP, Forgot Password & Profile)", () => {
  test("Login form shows no premature error, validates @ emails live, clears on fix, and blocks invalid submit", async ({ page }) => {
    await page.goto("/login");
    const loginForm = page.locator('form[action="/login"]').first();
    const loginInput = loginForm.locator("#login-u");
    const feedback = loginForm.locator("[data-email-feedback]");
    const badge = loginForm.locator("[data-email-valid-badge]");

    // No error or valid indicator before user interacts
    await expect(feedback).toBeHidden();
    await expect(badge).toBeHidden();

    // Empty submit blocked client-side (stays on /login without server POST)
    let loginPostCount = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && new URL(req.url()).pathname === "/login") loginPostCount += 1;
    });
    await loginForm.locator('button[type="submit"]').click();
    await expect(feedback).toBeVisible();
    await expect(feedback).toHaveText("Please enter your email or username.");
    await expect(loginInput).toHaveClass(/email-input-invalid/);
    expect(loginPostCount).toBe(0);

    // Invalid email without domain extension (user@gmail)
    await loginInput.fill("user@gmail");
    await expect(feedback).toBeVisible();
    await expect(feedback).toHaveText("Please enter a valid email address.");
    await expect(badge).toBeHidden();

    // Invalid submit stays blocked
    await loginForm.locator('button[type="submit"]').click();
    expect(loginPostCount).toBe(0);

    // Correcting to valid Gmail clears error and shows green check indicator
    await loginInput.fill("aspirant@gmail.com");
    await expect(feedback).toBeHidden();
    await expect(badge).toBeVisible();
    await expect(loginInput).toHaveClass(/email-input-valid/);

    // Plain username (without @) remains permitted on login without error
    await loginInput.fill("aarav_ias");
    await expect(feedback).toBeHidden();
    await expect(badge).toBeHidden();
  });

  test("Registration form validates on input/blur, supports Gmail/Outlook/Yahoo, blocks disposable & invalid submit", async ({ page }) => {
    await page.goto("/login");
    await page.locator("details summary").first().click();

    const regForm = page.locator('form[action="/login"]').nth(1);
    const emailInput = regForm.locator('input[name="email"]');
    const feedback = regForm.locator("[data-email-feedback]");
    const badge = regForm.locator("[data-email-valid-badge]");

    // No error before interaction
    await expect(feedback).toBeHidden();
    await expect(badge).toBeHidden();

    // Blur empty after focus marks error
    await emailInput.focus();
    await emailInput.blur();
    await expect(feedback).toBeVisible();
    await expect(feedback).toHaveText("Please enter a valid email address.");

    // Invalid format & missing TLD show inline error
    await emailInput.fill("bad@gmail");
    await expect(feedback).toHaveText("Please enter a valid email address.");
    await expect(badge).toBeHidden();

    // Fill remaining fields and verify invalid submit does not navigate/post
    await regForm.locator('input[name="full_name"]').fill("Playwright Validator");
    await regForm.locator('input[name="username"]').fill(`pw_val_${Date.now()}`);
    await regForm.locator('input[name="password"]').fill("ValidPass!2026");
    await regForm.locator('input[name="dpdpa_consent"]').check();

    let regPostCount = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && new URL(req.url()).pathname === "/login") regPostCount += 1;
    });

    await regForm.locator('button[type="submit"]').click();
    await expect(feedback).toBeVisible();
    expect(regPostCount).toBe(0);

    // Disposable email blocked on client before submission (including full shared domain list)
    for (const dispAddr of ["student@mailinator.com", "student@0-mail.com"]) {
      await emailInput.fill(dispAddr);
      await expect(feedback).toBeVisible();
      await expect(feedback).toContainText(/disposable/i);
      await regForm.locator('button[type="submit"]').click();
      expect(regPostCount).toBe(0);
    }

    // Valid Gmail, Outlook, and Yahoo clear error and display green check
    for (const validAddr of ["aspirant@gmail.com", "aspirant@outlook.com", "aspirant@yahoo.com"]) {
      await emailInput.fill(validAddr);
      await expect(feedback).toBeHidden();
      await expect(badge).toBeVisible();
      await expect(emailInput).toHaveClass(/email-input-valid/);
    }
  });

  test("Forgot Password form validates email in real time and prevents invalid submit", async ({ page }) => {
    await page.goto("/forgot-password");
    const fpForm = page.locator('form[action="/forgot-password"]');
    const fpInput = fpForm.locator("#fp-email");
    const feedback = fpForm.locator("[data-email-feedback]");
    const badge = fpForm.locator("[data-email-valid-badge]");

    await expect(feedback).toBeHidden();
    await fpInput.fill("invalid@domain");
    await expect(feedback).toHaveText("Please enter a valid email address.");

    let fpPosts = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && new URL(req.url()).pathname === "/forgot-password") fpPosts += 1;
    });
    await fpForm.locator('button[type="submit"]').click();
    expect(fpPosts).toBe(0);

    await fpInput.fill("valid.user@gmail.com");
    await expect(feedback).toBeHidden();
    await expect(badge).toBeVisible();
  });

  test("Verify-OTP change-email and Student Profile forms validate email live and block invalid submit", async ({ page }) => {
    // 1. Verify-OTP change-email form
    await page.goto("/verify-otp?email=pending.user%40gmail.com");
    await page.locator("details summary").first().click();
    const changeForm = page.locator('form[action="/verify-otp/change-email"]');
    const newEmailInput = changeForm.locator("#new-reg-email");
    const chFeedback = changeForm.locator("[data-email-feedback]");
    const chBadge = changeForm.locator("[data-email-valid-badge]");

    await expect(chFeedback).toBeHidden();
    await newEmailInput.fill("wrong@gmail");
    await expect(chFeedback).toHaveText("Please enter a valid email address.");

    let chPosts = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && new URL(req.url()).pathname === "/verify-otp/change-email") chPosts += 1;
    });
    await changeForm.locator("#confirm-reg-pass").fill("ValidPass!2026");
    await changeForm.locator('button[type="submit"]').click();
    expect(chPosts).toBe(0);

    await newEmailInput.fill("corrected.user@outlook.com");
    await expect(chFeedback).toBeHidden();
    await expect(chBadge).toBeVisible();

    // 2. Signed-in Student Profile email input
    const uname = `pw_prof_${Date.now()}`;
    await page.setExtraHTTPHeaders({ "X-Forwarded-For": "198.51.100.88" });
    await page.goto("/login");
    await page.locator("summary", { hasText: /Create Account/i }).click();
    const regForm = page.locator('form[action="/login"]').nth(1);
    await regForm.locator('input[name="full_name"]').fill("Profile Email Tester");
    await regForm.locator('input[name="username"]').fill(uname);
    await regForm.locator('input[name="email"]').fill(`${uname}@gmail.com`);
    await regForm.locator('input[name="password"]').fill("PwProfile!2026");
    await regForm.locator('input[name="dpdpa_consent"]').check();
    await regForm.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/verify-otp/);

    const db = new DatabaseSync(E2E_DB_PATH);
    db.prepare("UPDATE users SET email_verified = 1 WHERE username = ?").run(uname);
    db.close();

    await page.goto("/login");
    await page.locator('form[action="/login"] input[name="username"]').first().fill(uname);
    await page.locator('form[action="/login"] input[name="password"]').first().fill("PwProfile!2026");
    await page.locator('form[action="/login"] button[type="submit"]').first().click();

    await page.goto("/student/profile");
    const profInput = page.locator('input[name="email"]');
    const profForm = profInput.locator("xpath=ancestor::form[1]");
    const profFeedback = profForm.locator("[data-email-feedback]");
    const profBadge = profForm.locator("[data-email-valid-badge]");

    await profInput.fill("broken@domain");
    await expect(profFeedback).toHaveText("Please enter a valid email address.");

    let profPosts = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && new URL(req.url()).pathname === "/student/profile") profPosts += 1;
    });
    await profForm.locator('button[type="submit"]').click();
    expect(profPosts).toBe(0);

    await profInput.fill(`${uname}.updated@yahoo.com`);
    await expect(profFeedback).toBeHidden();
    await expect(profBadge).toBeVisible();
  });
});
