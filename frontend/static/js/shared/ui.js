/* Shared interactive UI: deck RBAC guards, mobile drawers, dropdowns, modals, accordions, Escape key */
(function () {
  "use strict";

  const DECK_REQUIRED_ROLE = [
    { prefix: "/student", role: "student" },
    { prefix: "/teacher", role: "teacher" },
    { prefix: "/manage", role: "admin" },
  ];

  function getActiveDeckRule(pathname) {
    return DECK_REQUIRED_ROLE.find(function (r) {
      return pathname === r.prefix || pathname.startsWith(r.prefix + "/");
    }) || null;
  }

  function enforceFrontendDeckGuard() {
    const redirectBox = document.querySelector("[data-deck-redirect]");
    if (redirectBox) {
      const target = redirectBox.getAttribute("data-deck-redirect");
      if (target && target.startsWith("/") && window.location.pathname !== target) {
        window.location.replace(target);
        return true;
      }
    }

    const body = document.body;
    if (!body) return false;
    const role = body.getAttribute("data-user-role") || "anonymous";
    const ownDeck = body.getAttribute("data-deck-url") || "/login";
    const rule = getActiveDeckRule(window.location.pathname);
    if (!rule) return false;

    if (role === "anonymous") {
      window.location.replace("/login?next=" + encodeURIComponent(window.location.pathname + window.location.search));
      return true;
    }
    if (role !== rule.role) {
      window.location.replace(ownDeck);
      return true;
    }
    return false;
  }

  if (enforceFrontendDeckGuard()) return;

  // Intercept same-origin fetch 401 (revoked session) and 403 (cross-deck forbidden)
  if (typeof window.fetch === "function") {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const res = await nativeFetch(input, init);
      try {
        const urlStr = typeof input === "string" ? input : (input && input.url ? input.url : "");
        const isSameOrigin = !urlStr || urlStr.startsWith("/") || urlStr.startsWith(window.location.origin);
        if (isSameOrigin) {
          if (res.status === 403) {
            const redirectDeck = res.headers.get("x-redirect-deck");
            if (redirectDeck && redirectDeck.startsWith("/") && window.location.pathname !== redirectDeck) {
              window.location.replace(redirectDeck);
            }
          } else if (res.status === 401 && getActiveDeckRule(window.location.pathname)) {
            window.location.replace("/login");
          }
        }
      } catch (_) {}
      return res;
    };

    // Re-verify active Session Key & role when returning to an open Deck tab or bfcache
    async function verifyLiveDeckSession() {
      const rule = getActiveDeckRule(window.location.pathname);
      if (!rule) return;
      try {
        const res = await nativeFetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" });
        if (res.status === 401) {
          window.location.replace("/login");
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (data.role && data.role !== rule.role && data.deck_url) {
            window.location.replace(data.deck_url);
          }
        }
      } catch (_) {}
    }

    window.addEventListener("pageshow", function (e) {
      if (e.persisted) verifyLiveDeckSession();
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") verifyLiveDeckSession();
    });
  }

  document.addEventListener("submit", function (e) {
    const form = e.target.closest("form[data-confirm]");
    if (form) {
      const msg = form.getAttribute("data-confirm") || "Are you sure?";
      if (!window.confirm(msg)) {
        e.preventDefault();
      }
    }
  });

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

  document.addEventListener("wheel", function () {
    if (document.activeElement && document.activeElement.type === "number") {
      document.activeElement.blur();
    }
  }, { passive: true });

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
        dot.setAttribute("aria-pressed", active ? "true" : "false");
        const pill = dot.firstElementChild || dot;
        pill.classList.toggle("bg-accent", active);
        pill.classList.toggle("w-6", active);
        pill.classList.toggle("bg-background", !active);
        pill.classList.toggle("w-2.5", !active);
        pill.classList.toggle("opacity-80", !active);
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

  // Reusable Real-Time Email Validation (backed by shared /static/js/shared/email_validation.js) + OTP resend cooldown
  const emailRules = window.NxtEmailRules || {
    normalizeEmail: function (v) { return String(v || "").trim().toLowerCase(); },
    isValidEmailFormat: function (v) { return /^[^\s@]+@[^\s@]+\.[a-z]{2,24}$/i.test(String(v || "").trim()); },
    isDisposableEmail: function () { return false; },
  };
  const normalizeEmailValue = emailRules.normalizeEmail;
  const isValidEmailFormat = emailRules.isValidEmailFormat;
  const isDisposableEmailHint = emailRules.isDisposableEmail;

  function validateEmailInput(raw, mode) {
    const val = normalizeEmailValue(raw);
    const checkMode = mode || "email";
    if (checkMode === "login") {
      if (!val) {
        return { ok: false, showCheck: false, error: "Please enter your email or username." };
      }
      if (!val.includes("@")) {
        return { ok: true, showCheck: false, error: "" };
      }
      if (!isValidEmailFormat(val)) {
        return { ok: false, showCheck: false, error: "Please enter a valid email address." };
      }
      return { ok: true, showCheck: true, error: "" };
    }
    if (!isValidEmailFormat(val)) {
      return { ok: false, showCheck: false, error: "Please enter a valid email address." };
    }
    if (checkMode === "register" && isDisposableEmailHint(val)) {
      return { ok: false, showCheck: false, error: "Temporary or disposable email addresses are not allowed." };
    }
    return { ok: true, showCheck: true, error: "" };
  }

  window.NxtEmailValidation = {
    normalizeEmailValue: normalizeEmailValue,
    isValidEmailFormat: isValidEmailFormat,
    isDisposableEmailHint: isDisposableEmailHint,
    validateEmailInput: validateEmailInput,
  };

  document.addEventListener("DOMContentLoaded", function () {
    const fieldControllers = [];

    document.querySelectorAll("[data-email-field], [data-reg-email-input]").forEach(function (input) {
      const form = input.closest("form");
      const wrapper = input.parentElement;
      const mode = input.getAttribute("data-email-mode") || (input.hasAttribute("data-reg-email-input") ? "register" : "email");
      const errEl =
        (wrapper && wrapper.parentElement ? wrapper.parentElement.querySelector("[data-email-feedback]") : null) ||
        (form ? form.querySelector("[data-email-feedback], [data-reg-email-error]") : null);
      const validBadge =
        (wrapper ? wrapper.querySelector("[data-email-valid-badge]") : null) ||
        (form ? form.querySelector("[data-email-valid-badge]") : null);
      let interacted = false;

      function applyResult(forceShow) {
        const shouldShow = interacted || Boolean(forceShow);
        if (!shouldShow) {
          input.classList.remove("email-input-valid", "email-input-invalid");
          input.removeAttribute("aria-invalid");
          if (errEl) {
            errEl.textContent = "";
            errEl.classList.add("hidden");
          }
          if (validBadge) validBadge.classList.add("hidden");
          return { ok: true };
        }
        const res = validateEmailInput(input.value, mode);
        input.setCustomValidity(res.ok ? "" : res.error);
        input.classList.toggle("email-input-invalid", !res.ok);
        input.classList.toggle("email-input-valid", res.ok && res.showCheck);
        input.setAttribute("aria-invalid", res.ok ? "false" : "true");
        if (errEl) {
          errEl.textContent = res.ok ? "" : res.error;
          errEl.classList.toggle("hidden", res.ok);
          errEl.classList.toggle("text-error", !res.ok);
        }
        if (validBadge) {
          validBadge.classList.toggle("hidden", !(res.ok && res.showCheck));
        }
        return res;
      }

      input.addEventListener("input", function () {
        interacted = true;
        applyResult(false);
      });
      input.addEventListener("blur", function () {
        interacted = true;
        applyResult(false);
      });

      fieldControllers.push({ input: input, form: form, validate: function () { interacted = true; return applyResult(true); } });
    });

    const handledForms = new Set();
    fieldControllers.forEach(function (ctrl) {
      if (!ctrl.form || handledForms.has(ctrl.form)) return;
      handledForms.add(ctrl.form);

      ctrl.form.querySelectorAll("[data-next-step]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          const emailCtrls = fieldControllers.filter(function (c) { return c.form === ctrl.form; });
          for (let i = 0; i < emailCtrls.length; i += 1) {
            if (!emailCtrls[i].validate().ok) {
              e.preventDefault();
              e.stopImmediatePropagation();
              emailCtrls[i].input.focus();
              return;
            }
          }
        });
      });

      ctrl.form.addEventListener("submit", function (e) {
        const emailCtrls = fieldControllers.filter(function (c) { return c.form === ctrl.form; });
        for (let i = 0; i < emailCtrls.length; i += 1) {
          const res = emailCtrls[i].validate();
          if (!res.ok) {
            e.preventDefault();
            emailCtrls[i].input.focus();
            return;
          }
        }
        if (ctrl.form.hasAttribute("novalidate") && !ctrl.form.checkValidity()) {
          e.preventDefault();
          ctrl.form.reportValidity();
        }
      });
    });

    const resendBtn = document.querySelector("[data-otp-resend-btn]");
    if (resendBtn) {
      let remaining = Number(resendBtn.getAttribute("data-cooldown") || 0);
      function renderCooldown() {
        if (remaining > 0) {
          resendBtn.disabled = true;
          resendBtn.classList.add("opacity-60", "cursor-not-allowed");
          resendBtn.textContent = "Resend OTP (" + remaining + "s)";
        } else {
          resendBtn.disabled = false;
          resendBtn.classList.remove("opacity-60", "cursor-not-allowed");
          resendBtn.textContent = "Resend OTP";
        }
      }
      renderCooldown();
      if (remaining > 0) {
        const cdTimer = window.setInterval(function () {
          remaining -= 1;
          renderCooldown();
          if (remaining <= 0) window.clearInterval(cdTimer);
        }, 1000);
      }
    }
  });

  // Register WebMCP tools for in-browser AI agents (immediately and on DOMContentLoaded)
  function registerWebMcpTools() {
    if (window.__nxtiasWebMcpRegistered) return;
    if (typeof navigator === "undefined" || !navigator.modelContext || typeof navigator.modelContext.registerTool !== "function") {
      return;
    }
    window.__nxtiasWebMcpRegistered = true;
    try {
      navigator.modelContext.registerTool({
        name: "search_courses",
        description: "Browse and filter UPSC CSE courses and batches at NXT IAS Academy.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Optional course keyword or subject" },
          },
        },
        execute: async function (input) {
          const q = input && input.query ? "?q=" + encodeURIComponent(input.query) : "";
          window.location.href = "/courses" + q;
          return { navigatedTo: "/courses" + q };
        },
      });
      navigator.modelContext.registerTool({
        name: "search_current_affairs",
        description: "Search Daily Current Affairs articles for UPSC CSE.",
        inputSchema: {
          type: "object",
          properties: {
            q: { type: "string", description: "Topic or keyword to search" },
          },
        },
        execute: async function (input) {
          const q = input && input.q ? "?q=" + encodeURIComponent(input.q) : "";
          window.location.href = "/current-affairs" + q;
          return { navigatedTo: "/current-affairs" + q };
        },
      });
      navigator.modelContext.registerTool({
        name: "open_counselling",
        description: "Open the NXT IAS counselling and demo booking page.",
        inputSchema: { type: "object", properties: {} },
        execute: async function () {
          window.location.href = "/contact#demo-booking";
          return { navigatedTo: "/contact#demo-booking" };
        },
      });
    } catch (_) {}
  }
  registerWebMcpTools();
  document.addEventListener("DOMContentLoaded", registerWebMcpTools);
  window.addEventListener("load", registerWebMcpTools);
  window.setTimeout(registerWebMcpTools, 0);
})();
