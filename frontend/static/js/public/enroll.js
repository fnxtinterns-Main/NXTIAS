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

  payBtn.addEventListener("click", async function () {
    if (toastEl) toastEl.classList.add("hidden");
    if (!rzpForm.reportValidity()) return;

    const rzpKey = rzpForm.getAttribute("data-razorpay-key") || "";
    if (!rzpKey || typeof window.Razorpay === "undefined") {
      showToast("Online payment is temporarily unavailable. Please try again shortly or contact our counselling desk.");
      return;
    }

    const createUrl = rzpForm.getAttribute("data-create-url");
    const verifyUrl = rzpForm.getAttribute("data-verify-url");
    const successUrl = rzpForm.getAttribute("data-success-url") || "/student/dashboard";
    const courseTitle = rzpForm.getAttribute("data-course-title") || "NXT IAS Course";
    const fd = new FormData(rzpForm);

    payBtn.disabled = true;
    try {
      const res = await fetch(createUrl, { method: "POST", body: fd });
      const order = await res.json();
      if (!res.ok) {
        showToast(order.error || "Could not create payment order.");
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
          const vfd = new FormData();
          vfd.append("csrfmiddlewaretoken", fd.get("csrfmiddlewaretoken"));
          vfd.append("razorpay_order_id", response.razorpay_order_id);
          vfd.append("razorpay_payment_id", response.razorpay_payment_id);
          vfd.append("razorpay_signature", response.razorpay_signature);
          const vres = await fetch(verifyUrl, { method: "POST", body: vfd });
          if (vres.ok) {
            window.location.href = successUrl;
          } else {
            showToast("Payment verification failed.");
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
