/* Shared local Canvas bar charts for Student & Admin dashboards (CSP-safe, zero CDN) */
(function () {
  "use strict";

  const styles = getComputedStyle(document.documentElement);
  const crimson = styles.getPropertyValue("--color-crimson").trim() || "#8B1E1E";
  const accent = styles.getPropertyValue("--color-accent").trim() || "#D4AF37";
  const highlight = styles.getPropertyValue("--color-highlight").trim() || "#D4AF37";
  const text = styles.getPropertyValue("--color-text").trim() || "#F5F2EB";

  document.querySelectorAll("[data-student-chart], [data-chart-canvas]").forEach(function (canvas) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let labels = [];
    let values = [];
    try {
      labels = JSON.parse(canvas.getAttribute("data-labels") || "[]");
      values = JSON.parse(canvas.getAttribute("data-values") || "[]");
    } catch (_) {
      return;
    }
    if (!Array.isArray(labels) || !Array.isArray(values) || !labels.length) {
      if (canvas.hasAttribute("data-chart-canvas")) {
        ctx.fillStyle = text;
        ctx.font = "13px Inter, sans-serif";
        ctx.fillText("No chart data yet", 20, 40);
      }
      return;
    }

    const unit = canvas.getAttribute("data-unit") || "";
    const isAdmin = canvas.hasAttribute("data-chart-canvas");
    const w = canvas.width;
    const h = canvas.height;
    const pad = 32;
    const maxVal = Math.max.apply(null, values.map(function (v) { return Math.max(0, Number(v) || 0); }).concat([1]));
    const gap = isAdmin ? 14 : 16;
    const barW = Math.max(isAdmin ? 18 : 20, (w - pad * 2) / labels.length - gap);
    const offset = isAdmin ? 7 : 8;

    ctx.clearRect(0, 0, w, h);
    ctx.font = "11px Inter, sans-serif";
    labels.forEach(function (lbl, i) {
      const raw = Number(values[i] || 0);
      const val = Math.max(0, Number.isFinite(raw) ? raw : 0);
      const x = pad + i * ((w - pad * 2) / labels.length) + offset;
      const barH = Math.round((val / maxVal) * (h - pad * 2));
      const y = h - pad - barH;
      ctx.fillStyle = i % 2 === 0 ? crimson : accent;
      ctx.fillRect(x, y, barW, barH);
      ctx.fillStyle = highlight;
      ctx.fillText(String(raw) + unit, x + 2, Math.max(12, y - 4));
      ctx.fillStyle = text;
      ctx.fillText(String(lbl).slice(0, 10), x, h - 10);
    });
  });
})();
