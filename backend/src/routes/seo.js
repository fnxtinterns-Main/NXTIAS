"use strict";

const express = require("express");
const { db } = require("../db");

const router = express.Router();

function escXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

router.get("/robots.txt", (req, res) => {
  const baseUrl = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.send(
    [
      "User-agent: *",
      "Allow: /",
      "Disallow: /manage/",
      "Disallow: /student/",
      "Disallow: /teacher/",
      "Disallow: /api/",
      "",
      "Content-Signal: search=yes, ai-train=no",
      "",
      `Sitemap: ${baseUrl}/sitemap.xml`,
    ].join("\n")
  );
});

router.get("/sitemap.xml", async (req, res) => {
  const baseUrl = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
  const staticPaths = [
    "/",
    "/courses",
    "/classes",
    "/current-affairs",
    "/ai-pilot",
    "/human-intervention",
    "/resources",
    "/about",
    "/contact",
    "/privacy-policy",
    "/terms",
    "/refund-policy",
    "/grievance",
  ];
  const courseSlugs = (await db.all("SELECT slug FROM courses ORDER BY id ASC")).map((c) => `/courses/${c.slug}`);
  const allPaths = [...staticPaths, ...courseSlugs];
  const lastmod = new Date().toISOString().slice(0, 10);
  const urlsXml = allPaths
    .map((p) => `  <url><loc>${escXml(`${baseUrl}${p}`)}</loc><lastmod>${lastmod}</lastmod></url>`)
    .join("\n");
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  return res.send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`
  );
});

router.get("/llms.txt", async (req, res) => {
  const baseUrl = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
  const courses = await db.all("SELECT title, slug, fee FROM courses ORDER BY id LIMIT 10");
  const courseLines = courses.map((c) => {
    const fee = Number(c.fee || 0);
    const price = fee > 0 ? `₹${fee.toLocaleString("en-IN")} + 18% GST` : "Free";
    return `- [${c.title}](${baseUrl}/courses/${c.slug}): ${price}`;
  });
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.send(
    [
      "# NXT IAS Academy (Futurenxt Edutech Pvt. Ltd.)",
      "",
      "> India's Premier UPSC CSE Hybrid Academy in Patna & Ranchi blending AI Pilot analytics with Ex-Bureaucrat mentorship.",
      "",
      "## Key Pages",
      `- [Home](${baseUrl}/): Overview, 3-Step Learning Method, Expert Guidance & Mentoring, FAQs`,
      `- [Courses & Batches](${baseUrl}/courses): UPSC Foundation, Prelims, Mains & Optional batches`,
      `- [Live & Hybrid Classes](${baseUrl}/classes): Enrolled student live & recorded lecture schedule`,
      `- [Daily Current Affairs](${baseUrl}/current-affairs): Daily PIB & editorial briefs`,
      `- [Prelims AI Pilot Practice](${baseUrl}/ai-pilot): UPSC Prelims MCQs and CBT practice`,
      `- [Mains & Mentors](${baseUrl}/human-intervention): AI + Ex-IAS Mains answer evaluation`,
      `- [Study Resources](${baseUrl}/resources): Curated UPSC preparation resources`,
      `- [About Us](${baseUrl}/about): Faculty, centres in Patna & Ranchi, and pedagogy`,
      `- [Contact & Counselling](${baseUrl}/contact): Book counselling or reach us at info@nxtias.in / +91 9801506511`,
      `- [Sitemap](${baseUrl}/sitemap.xml)`,
      "",
      "## Featured Courses",
      ...courseLines,
    ].join("\n")
  );
});

router.get("/.well-known/mcp/server-card.json", (req, res) => {
  const baseUrl = res.locals.baseUrl || `${req.protocol}://${req.get("host")}`;
  return res.json({
    serverInfo: {
      name: "nxtias-webmcp",
      version: "1.0.0",
      title: "NXT IAS Academy",
      description: "UPSC CSE Hybrid Coaching, Courses, Prelims Practice & Daily Current Affairs platform.",
    },
    transport: {
      type: "streamable-http",
      endpoint: `${baseUrl}/courses`,
    },
    capabilities: {
      tools: true,
      resources: true,
      prompts: false,
    },
    tools: [
      {
        name: "search_courses",
        description: "Browse and filter UPSC CSE courses and batches at NXT IAS Academy.",
        inputSchema: { type: "object", properties: { query: { type: "string" } } },
      },
      {
        name: "search_current_affairs",
        description: "Search Daily Current Affairs articles for UPSC CSE.",
        inputSchema: { type: "object", properties: { q: { type: "string" } } },
      },
      {
        name: "open_counselling",
        description: "Open the NXT IAS counselling and demo booking page.",
        inputSchema: { type: "object", properties: {} },
      },
    ],
  });
});

module.exports = router;
