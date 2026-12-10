/* Student Recorded Lecture Player: resume playback and auto-save progress every 15s */
(function () {
  "use strict";

  const video = document.querySelector("[data-recording-player]");
  if (!video) return;

  const progressUrl = video.getAttribute("data-progress-url");
  const startSeconds = parseInt(video.getAttribute("data-start-seconds") || "0", 10) || 0;
  const statusEl = document.getElementById("player-progress-label");
  const csrfInput = document.querySelector("[name=csrfmiddlewaretoken]");
  const csrfToken = csrfInput ? csrfInput.value : "";
  let lastSaved = -1;

  video.addEventListener("loadedmetadata", function () {
    if (startSeconds > 0 && (!video.duration || startSeconds < video.duration - 2)) {
      video.currentTime = startSeconds;
    }
  });

  function sendProgress(force) {
    const secs = Math.floor(video.currentTime || 0);
    if (!force && Math.abs(secs - lastSaved) < 10) return;
    lastSaved = secs;
    const body = new URLSearchParams({ watched_seconds: String(secs) });
    fetch(progressUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-CSRFToken": csrfToken,
      },
      body: body.toString(),
      credentials: "same-origin",
    })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        if (data && statusEl) {
          statusEl.textContent = String(data.progress_percent || 0) + "% watched";
        }
      })
      .catch(function () {});
  }

  window.setInterval(function () {
    if (!video.paused && !video.ended) {
      sendProgress(false);
    }
  }, 15000);

  video.addEventListener("pause", function () {
    sendProgress(true);
  });
  video.addEventListener("ended", function () {
    sendProgress(true);
  });
})();
