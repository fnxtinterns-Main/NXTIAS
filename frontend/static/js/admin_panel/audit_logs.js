/* Admin audit log filter & CSV export */
(function () {
  "use strict";

  document.addEventListener("click", function (e) {
    const csvBtn = e.target.closest("[data-export-csv]");
    if (!csvBtn) return;
    const table = document.getElementById(csvBtn.getAttribute("data-export-csv"));
    if (!table) return;
    const rows = Array.from(table.querySelectorAll("tr")).map(function (tr) {
      return Array.from(tr.querySelectorAll("th, td"))
        .map(function (cell) {
          return '"' + cell.innerText.replace(/\s+/g, " ").trim().replace(/"/g, '""') + '"';
        })
        .join(",");
    });
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nxtias-audit-logs.csv";
    a.click();
    URL.revokeObjectURL(url);
  });

  const auditFilter = document.getElementById("audit-filter-input");
  if (auditFilter) {
    auditFilter.addEventListener("input", function () {
      const q = auditFilter.value.toLowerCase();
      document.querySelectorAll("#audit-logs-table tbody tr").forEach(function (tr) {
        tr.classList.toggle("hidden", !tr.innerText.toLowerCase().includes(q));
      });
    });
  }
})();
