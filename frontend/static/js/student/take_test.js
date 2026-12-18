/* Student CBT Exam Timer, Question Palette & LocalStorage Autosave */
(function () {
  "use strict";

  const cbtForm = document.querySelector("[data-cbt-form]");
  if (!cbtForm) return;

  const testId = cbtForm.getAttribute("data-test-id") || "default";
  const storageKey = "nxtias_cbt_" + testId;
  const durationMin = parseInt(cbtForm.getAttribute("data-duration-min") || "30", 10);
  const timerEl = document.getElementById("cbt-timer");
  let remaining = durationMin * 60;

  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
    if (saved && typeof saved === "object" && !Array.isArray(saved) && Object.getPrototypeOf(saved) === Object.prototype) {
      const esc = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape.bind(CSS) : function (s) { return String(s); };
      Object.keys(saved).forEach(function (name) {
        const val = saved[name];
        if (!/^q_\d+$/.test(name) || typeof val !== "string" || !/^[A-D]$/.test(val)) return;
        const radio = cbtForm.querySelector('input[name="' + esc(name) + '"][value="' + esc(val) + '"]');
        if (radio) radio.checked = true;
      });
    }
  } catch (_) {}

  function updatePalette() {
    const saved = {};
    cbtForm.querySelectorAll('input[type="radio"]:checked').forEach(function (r) {
      saved[r.name] = r.value;
      const badge = document.querySelector('[data-palette-q="' + r.name + '"]');
      if (badge) {
        badge.classList.add("bg-secondary", "text-on-secondary");
        badge.classList.remove("bg-background", "text-highlight");
      }
    });
    try {
      localStorage.setItem(storageKey, JSON.stringify(saved));
    } catch (_) {}
  }

  cbtForm.addEventListener("change", updatePalette);
  updatePalette();

  if (timerEl) {
    const interval = setInterval(function () {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(interval);
        try {
          localStorage.removeItem(storageKey);
        } catch (_) {}
        cbtForm.submit();
        return;
      }
      const m = String(Math.floor(remaining / 60)).padStart(2, "0");
      const s = String(remaining % 60).padStart(2, "0");
      timerEl.textContent = m + ":" + s;
    }, 1000);
  }

  cbtForm.addEventListener("submit", function (e) {
    if (remaining > 0 && !cbtForm.dataset.confirmed) {
      if (!window.confirm("Submit your UPSC Prelims CBT test now?")) {
        e.preventDefault();
        return;
      }
      cbtForm.dataset.confirmed = "1";
    }
    try {
      localStorage.removeItem(storageKey);
    } catch (_) {}
  });
})();
