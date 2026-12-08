/* Teacher bulk attendance preset helper */
(function () {
  "use strict";

  document.addEventListener("click", function (e) {
    const bulkBtn = e.target.closest("[data-bulk-attendance]");
    if (!bulkBtn) return;
    const val = bulkBtn.getAttribute("data-bulk-attendance");
    document.querySelectorAll("[data-attendance-select]").forEach(function (sel) {
      sel.value = val;
    });
  });
})();
