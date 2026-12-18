/* Razorpay checkout handler for course enrollment */
(function () {
  "use strict";

  const rzpForm = document.querySelector("[data-razorpay-form]");
  const payBtn = document.getElementById("rzp-pay-btn");
  const toastEl = document.getElementById("enroll-toast");
  if (!rzpForm || !payBtn) return;

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
  }

  function toUrlEncoded(formData) {
    const params = new URLSearchParams();
    formData.forEach(function (val, key) {
      params.append(key, String(val));
    });
    return params.toString();
  }

  payBtn.addEventListener("click", async function () {
    if (toastEl) toastEl.classList.add("hidden");
    if (!rzpForm.reportValidity()) return;

    const rzpKey = rzpForm.getAttribute("data-razorpay-key") || "";
    const createUrl = rzpForm.getAttribute("data-create-url");
    const verifyUrl = rzpForm.getAttribute("data-verify-url");
    const successUrl = rzpForm.getAttribute("data-success-url") || "/student/dashboard";
    const courseTitle = rzpForm.getAttribute("data-course-title") || "NXT IAS Course";
    const fd = new FormData(rzpForm);
    const csrfToken = String(fd.get("csrfmiddlewaretoken") || "");

    payBtn.disabled = true;
    try {
      const res = await fetch(createUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-CSRFToken": csrfToken,
        },
        body: toUrlEncoded(fd),
      });
      if (res.redirected) {
        window.location.href = res.url;
        return;
      }
      const ctype = String(res.headers.get("content-type") || "").toLowerCase();
      if (!ctype.includes("application/json")) {
        showToast("Checkout error (" + res.status + "). Please refresh and try again.");
        payBtn.disabled = false;
        return;
      }
      const order = await res.json();
      if (!res.ok) {
        showToast(order.error || "Could not create payment order.");
        payBtn.disabled = false;
        return;
      }
      if (order.free_enrollment) {
        window.location.href = order.redirect_url || successUrl;
        return;
      }
      if ((!order.key_id && !rzpKey) || typeof window.Razorpay === "undefined") {
        showToast("Online payment is temporarily unavailable. Please try again shortly or contact our counselling desk.");
        payBtn.disabled = false;
        return;
      }
      const rzp = new window.Razorpay({
        key: order.key_id || rzpKey,
        amount: order.amount,
        currency: order.currency,
        name: "NXT IAS Academy",
        description: courseTitle,
        order_id: order.order_id,
        handler: async function (response) {
          const verifyBody = new URLSearchParams({
            csrfmiddlewaretoken: csrfToken,
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
          try {
            const vres = await fetch(verifyUrl, {
              method: "POST",
              headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                "X-CSRFToken": csrfToken,
              },
              body: verifyBody.toString(),
            });
            if (vres.ok) {
              window.location.href = successUrl;
            } else {
              showToast("Payment verification failed.");
              payBtn.disabled = false;
            }
          } catch (_) {
            showToast("Network error while verifying payment. Please check Invoices or refresh.");
            payBtn.disabled = false;
          }
        },
        modal: {
          ondismiss: function () {
            payBtn.disabled = false;
          },
        },
        theme: {
          color:
            getComputedStyle(document.documentElement)
              .getPropertyValue("--color-crimson")
              .trim() || "#8B1E1E",
        },
      });
      rzp.open();
    } catch (_) {
      showToast("Network error while starting checkout. Please try again.");
      payBtn.disabled = false;
    }
  });
})();
