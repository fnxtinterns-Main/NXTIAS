/* Admin local Canvas bar charts (zero external CDN dependency) */
(function () {
  "use strict";

  const styles = getComputedStyle(document.documentElement);
  const secondary = styles.getPropertyValue("--color-secondary").trim() || "#121212";
  const accent = styles.getPropertyValue("--color-accent").trim() || "#D4AF37";
  const highlight = styles.getPropertyValue("--color-highlight").trim() || "#D4AF37";
  const text = styles.getPropertyValue("--color-text").trim() || "#F5F2EB";

  document.querySelectorAll("[data-chart-canvas]").forEach(function (canvas) {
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
    if (!labels.length) {
      ctx.fillStyle = text;
      ctx.font = "13px Inter, sans-serif";
      ctx.fillText("No chart data yet", 20, 40);
      return;
    }
    const w = canvas.width;
    const h = canvas.height;
    const pad = 32;
    const maxVal = Math.max.apply(null, values.concat([1]));
    const barW = Math.max(18, (w - pad * 2) / labels.length - 14);

    ctx.clearRect(0, 0, w, h);
    ctx.font = "11px Inter, sans-serif";
    labels.forEach(function (lbl, i) {
      const x = pad + i * ((w - pad * 2) / labels.length) + 7;
      const barH = Math.round(((values[i] || 0) / maxVal) * (h - pad * 2));
      const y = h - pad - barH;
      ctx.fillStyle = i % 2 === 0 ? secondary : accent;
      ctx.fillRect(x, y, barW, barH);
      ctx.fillStyle = highlight;
      ctx.fillText(String(values[i] || 0), x + 2, Math.max(12, y - 4));
      ctx.fillStyle = text;
      ctx.fillText(String(lbl).slice(0, 10), x, h - 10);
    });
  });
})();
