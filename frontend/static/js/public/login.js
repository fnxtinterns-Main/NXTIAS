/* Login / Register / OTP tabs & Show/Hide password toggle */
(function () {
  "use strict";

  document.addEventListener("click", function (e) {
    const pwBtn = e.target.closest("[data-toggle-password]");
    if (pwBtn) {
      const input = document.getElementById(pwBtn.getAttribute("data-toggle-password"));
      if (input) {
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        pwBtn.textContent = show ? "Hide" : "Show";
        pwBtn.setAttribute("aria-pressed", String(show));
      }
      return;
    }

    const tabBtn = e.target.closest("[data-tab-target]");
    if (tabBtn) {
      const group = tabBtn.getAttribute("data-tab-group");
      const target = tabBtn.getAttribute("data-tab-target");
      document.querySelectorAll('[data-tab-group="' + group + '"]').forEach(function (b) {
        b.classList.remove("bg-secondary", "text-on-secondary");
        b.classList.add("bg-surface-hover", "text-highlight");
        b.setAttribute("aria-selected", "false");
      });
      tabBtn.classList.add("bg-secondary", "text-on-secondary");
      tabBtn.classList.remove("bg-surface-hover", "text-highlight");
      tabBtn.setAttribute("aria-selected", "true");

      document.querySelectorAll('[data-tab-panel="' + group + '"]').forEach(function (p) {
        p.classList.toggle("hidden", p.id !== target);
      });
    }
  });
})();
