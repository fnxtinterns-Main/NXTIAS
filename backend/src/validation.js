"use strict";

const { z } = require("zod");
const DOMPurify = require("isomorphic-dompurify");
const { isValidEmailFormat } = require("./email_validation");

function sanitizeHtml(input) {
  return DOMPurify.sanitize(String(input || ""), {
    ALLOWED_TAGS: ["b", "i", "em", "strong", "p", "br", "ul", "ol", "li"],
    ALLOWED_ATTR: [],
  }).trim();
}

function sanitizePlainText(input, maxLen = 5000) {
  const clean = DOMPurify.sanitize(String(input || ""), { ALLOWED_TAGS: [], ALLOWED_ATTR: [] })
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return clean.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

const registerSchema = z.object({
  full_name: z.string().trim().min(2, "Full name must be at least 2 characters.").max(120),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters.")
    .max(60)
    .regex(/^[A-Za-z0-9_.-]+$/, "Username may contain only letters, numbers, underscores, dots, and hyphens."),
  email: z.string().trim().email("Please enter a valid email address.").max(254),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  requested_role: z.enum(["student", "faculty", "admin"]).optional().default("student"),
});

const contactSchema = z.object({
  full_name: z.string().trim().min(2, "Please enter your full name.").max(140),
  phone: z
    .string()
    .trim()
    .refine((v) => v.replace(/\D/g, "").length >= 10, "Please enter a valid 10-digit phone number."),
  email: z
    .string()
    .trim()
    .max(254)
    .refine((v) => !v || isValidEmailFormat(v), "Please enter a valid email address.")
    .optional()
    .default(""),
  preferred_mode: z.string().trim().max(30).optional().default("Online"),
});

function parseWithSchema(schema, data) {
  const res = schema.safeParse(data);
  if (res.success) return { ok: true, data: res.data, error: null };
  const firstMsg = res.error?.issues?.[0]?.message || "Invalid input.";
  return { ok: false, data: null, error: firstMsg };
}

function isTurnstileEnabled() {
  return Boolean((process.env.TURNSTILE_SITE_KEY || "").trim() && (process.env.TURNSTILE_SECRET_KEY || "").trim());
}

async function verifyTurnstile(token, remoteIp = "") {
  const secret = (process.env.TURNSTILE_SECRET_KEY || "").trim();
  if (!secret || !isTurnstileEnabled()) return { ok: true, bypassed: true };
  const cleanToken = String(token || "").trim();
  if (!cleanToken) return { ok: false, error: "Please complete the bot verification check." };
  try {
    const body = new URLSearchParams({ secret, response: cleanToken });
    if (remoteIp) body.set("remoteip", remoteIp);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { ok: false, error: "Bot verification service unavailable." };
    const data = await res.json();
    if (!data.success) return { ok: false, error: "Bot verification failed. Please try again." };
    return { ok: true, bypassed: false };
  } catch (err) {
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, error: timedOut ? "Bot verification timed out. Please try again." : "Bot verification failed. Please try again." };
  }
}

module.exports = {
  sanitizeHtml,
  sanitizePlainText,
  registerSchema,
  contactSchema,
  parseWithSchema,
  isTurnstileEnabled,
  verifyTurnstile,
};
