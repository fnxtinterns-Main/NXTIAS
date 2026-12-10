/* Shared interactive UI: mobile drawers, dropdowns, modals, accordions, Escape key */
(function () {
  "use strict";

  document.addEventListener("click", function (e) {
    const toggleBtn = e.target.closest("[data-drawer-toggle]");
    if (toggleBtn) {
      const drawer = document.getElementById(toggleBtn.getAttribute("data-drawer-toggle"));
      if (drawer) {
        const isHidden = drawer.classList.contains("hidden");
        drawer.classList.toggle("hidden", !isHidden);
        toggleBtn.setAttribute("aria-expanded", String(isHidden));
      }
      return;
    }

    const closeBtn = e.target.closest("[data-drawer-close]");
    if (closeBtn) {
      const drawer = document.getElementById(closeBtn.getAttribute("data-drawer-close"));
      if (drawer) drawer.classList.add("hidden");
      return;
    }

    const ddBtn = e.target.closest("[data-dropdown-toggle]");
    if (ddBtn) {
      const menu = document.getElementById(ddBtn.getAttribute("data-dropdown-toggle"));
      if (menu) {
        const open = menu.classList.contains("hidden");
        document.querySelectorAll("[data-dropdown-menu]").forEach(function (m) {
          m.classList.add("hidden");
        });
        menu.classList.toggle("hidden", !open);
        ddBtn.setAttribute("aria-expanded", String(open));
      }
      return;
    }

    if (!e.target.closest("[data-dropdown-wrapper]")) {
      document.querySelectorAll("[data-dropdown-menu]").forEach(function (m) {
        m.classList.add("hidden");
      });
    }

    const openModalBtn = e.target.closest("[data-modal-open]");
    if (openModalBtn) {
      const modal = document.getElementById(openModalBtn.getAttribute("data-modal-open"));
      if (modal) {
        modal.classList.remove("hidden");
        const firstFocus = modal.querySelector("button, a, input, select, textarea");
        if (firstFocus) firstFocus.focus();
      }
      return;
    }

    const closeModalBtn = e.target.closest("[data-modal-close]");
    if (closeModalBtn) {
      const modal = document.getElementById(closeModalBtn.getAttribute("data-modal-close"));
      if (modal) modal.classList.add("hidden");
      return;
    }

    const accBtn = e.target.closest("[data-accordion-btn]");
    if (accBtn) {
      const panel = document.getElementById(accBtn.getAttribute("aria-controls"));
      if (panel) {
        const expanded = accBtn.getAttribute("aria-expanded") === "true";
        accBtn.setAttribute("aria-expanded", String(!expanded));
        panel.classList.toggle("hidden", expanded);
      }
    }
  });

  document.addEventListener("change", function (e) {
    const el = e.target.closest("[data-autosubmit]");
    if (el && el.form) {
      el.form.submit();
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      document.querySelectorAll("[data-esc-close]").forEach(function (el) {
        el.classList.add("hidden");
      });
    }
  });

  // Dynamic exact 3-second Hero Poster Carousel
  document.querySelectorAll("[data-hero-carousel]").forEach(function (carousel) {
    if (carousel.dataset.carouselInit === "1") return;
    carousel.dataset.carouselInit = "1";

    const slides = Array.from(carousel.querySelectorAll("[data-carousel-slide]"));
    const dots = Array.from(carousel.querySelectorAll("[data-carousel-dot]"));
    if (slides.length < 2) return;

    let current = 0;
    const intervalMs = 3000;
    let timer = null;

    function showSlide(index) {
      current = (index + slides.length) % slides.length;
      slides.forEach(function (slide, idx) {
        slide.classList.toggle("hidden", idx !== current);
      });
      dots.forEach(function (dot, idx) {
        const active = idx === current;
        dot.setAttribute("aria-selected", active ? "true" : "false");
        dot.classList.toggle("bg-accent", active);
        dot.classList.toggle("w-6", active);
        dot.classList.toggle("bg-background", !active);
        dot.classList.toggle("w-2.5", !active);
        dot.classList.toggle("opacity-80", !active);
      });
    }

    function startAuto() {
      if (timer !== null) {
        window.clearInterval(timer);
      }
      timer = window.setInterval(function () {
        showSlide(current + 1);
      }, intervalMs);
    }

    const prevBtn = carousel.querySelector("[data-carousel-prev]");
    const nextBtn = carousel.querySelector("[data-carousel-next]");
    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        showSlide(current - 1);
        startAuto();
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        showSlide(current + 1);
        startAuto();
      });
    }
    dots.forEach(function (dot, idx) {
      dot.addEventListener("click", function () {
        showSlide(idx);
        startAuto();
      });
    });

    startAuto();
  });

  // Cross-deck & session-revocation frontend guard (HTMX errors + bfcache pageshow)
  document.addEventListener("htmx:responseError", function (e) {
    const xhr = e.detail && e.detail.xhr;
    if (!xhr) return;
    if (xhr.status === 401) {
      window.location.assign("/login");
      return;
    }
    if (xhr.status === 403) {
      const redirectTo = xhr.getResponseHeader("X-Redirect-To");
      if (redirectTo && redirectTo.startsWith("/")) {
        window.location.assign(redirectTo);
      }
    }
  });

  window.addEventListener("pageshow", function (e) {
    if (!e.persisted) return;
    const p = window.location.pathname;
    if (p.indexOf("/student") === 0 || p.indexOf("/teacher") === 0 || p.indexOf("/manage") === 0) {
      fetch("/api/auth/session", { credentials: "same-origin", headers: { Accept: "application/json" } })
        .then(function (res) {
          if (res.status === 401) {
            window.location.assign("/login");
            return null;
          }
          return res.json();
        })
        .then(function (data) {
          if (data && data.deck_url && p.indexOf(data.deck_url.split("/")[1]) !== 1) {
            window.location.assign(data.deck_url);
          }
        })
        .catch(function () {});
    }
  });
})();
