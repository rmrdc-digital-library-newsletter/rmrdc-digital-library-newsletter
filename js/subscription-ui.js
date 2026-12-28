(function () {
  async function functionErrorMessage(error) {
    if (error?.context instanceof Response) {
      const body = await error.context.clone().json().catch(() => null);
      if (typeof body?.error === "string") return body.error;
    }
    return typeof error?.message === "string" ? error.message : "Please try again.";
  }

  function setCheckoutStatus(modal, message, isError = false) {
    const status = modal.querySelector("[data-subscription-status]");
    if (!status) return;
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle("error", isError);
  }

  async function initializeCheckout(modal, button) {
    button.disabled = true;
    button.textContent = "Preparing secure checkout…";
    setCheckoutStatus(modal, "Connecting to Paystack…");
    try {
      if (!window.db?.functions) throw new Error("Payment is unavailable. Please refresh and try again.");
      const { data, error } = await window.db.functions.invoke("investor-subscription", {
        body: { action: "initialize" },
      });
      if (error) throw new Error(data?.error || await functionErrorMessage(error));
      if (!data?.authorization_url) throw new Error(data?.error || "Could not start payment.");

      const checkoutUrl = new URL(data.authorization_url);
      if (checkoutUrl.origin !== "https://checkout.paystack.com") {
        throw new Error("Unexpected checkout destination.");
      }
      window.location.assign(checkoutUrl.toString());
    } catch (error) {
      console.error("Could not start investor subscription checkout:", error);
      setCheckoutStatus(modal, error.message || "Could not start payment. Please try again.", true);
      button.disabled = false;
      button.textContent = "Pay ₦25,000 for 1 year";
    }
  }

  function openSubscriptionModal(context) {
    let modal = document.getElementById("subscriptionChoiceModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "subscriptionChoiceModal";
      modal.className = "subscription-choice-overlay";
      modal.innerHTML = `<div class="subscription-choice-modal" role="dialog" aria-modal="true" aria-labelledby="subChoiceTitle">
        <button class="subscription-choice-close" aria-label="Close">×</button>
        <div class="subscription-choice-head"><span class="subscription-kicker">RMRDC INTELLIGENCE ACCESS</span><h2 id="subChoiceTitle">Choose your RMRDC access</h2><p>Discover approved opportunities for free, or unlock full investor intelligence with annual access.</p></div>
        <div class="subscription-plans compact-plans">
          <article class="subscription-plan"><div class="plan-icon">◉</div><h3>Discovery</h3><p class="plan-price">Free</p><p>Explore technologies, patents, TIC products and public RMRDC information.</p><ul><li>Smart search</li><li>Basic technology profiles</li><li>Public RMRDC information</li></ul><span class="plan-current">Available now</span></article>
          <article class="subscription-plan featured"><span class="plan-ribbon">ANNUAL ACCESS</span><div class="plan-icon">◆</div><h3>Investor Intelligence</h3><p class="plan-price">₦25,000 <small>/ year</small></p><p>One-time Paystack payment. Access remains active for one year; it does not auto-renew.</p><ul><li>Technical & production intelligence</li><li>Market & raw-material information</li><li>IP & commercialisation information</li><li>Investor engagement requests</li><li>RMRDC-facilitated matching</li></ul>
            <button class="btn btn-primary plan-cta" type="button" data-start-investor-subscription hidden>Pay ₦25,000 for 1 year</button>
            <a class="btn btn-primary plan-cta" data-subscription-signup href="subscribe.html?tab=register">Subscribe / Create Account</a>
          </article>
          <article class="subscription-plan"><div class="plan-icon">▣</div><h3>Institutional</h3><p class="plan-price">RMRDC Partner</p><p>For organisations requiring broader intelligence, structured engagement and institutional access.</p><ul><li>Advanced intelligence access</li><li>Technology matching</li><li>Deal Room participation</li><li>Institutional engagement</li></ul><a class="btn btn-outline plan-cta" href="contact.html">Contact RMRDC</a></article>
        </div>
        <p class="rti-eoi-status" data-subscription-status role="status" aria-live="polite" hidden></p>
        <div class="subscription-assurance"><span>🔒</span><div><strong>Controlled access</strong><p>Payment is verified by Paystack before access is activated. Sensitive researcher and commercial information remains protected.</p></div></div>
      </div>`;
      document.body.appendChild(modal);
      const close = () => modal.classList.add("hidden");
      modal.querySelector(".subscription-choice-close").onclick = close;
      modal.addEventListener("click", event => {
        if (event.target === modal) close();
      });
      modal.querySelector("[data-start-investor-subscription]").addEventListener("click", event => {
        initializeCheckout(modal, event.currentTarget);
      });
      document.addEventListener("keydown", event => {
        if (event.key === "Escape") close();
      });
    }

    const isInvestor = context?.role === "investor" || document.body?.dataset.portal === "investor";
    modal.querySelector("[data-start-investor-subscription]").hidden = !isInvestor;
    modal.querySelector("[data-subscription-signup]").hidden = isInvestor;
    modal.classList.remove("hidden");
    return modal;
  }

  async function verifySubscriptionReturn() {
    if (document.body?.dataset.portal !== "investor") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("subscription_payment") !== "verify") return;

    const reference = url.searchParams.get("reference") || url.searchParams.get("trxref");
    const modal = openSubscriptionModal({ role: "investor" });
    if (!reference) {
      setCheckoutStatus(modal, "Paystack did not return a payment reference. Contact RMRDC support if you were charged.", true);
      return;
    }

    setCheckoutStatus(modal, "Verifying your payment with Paystack…");
    try {
      const { data, error } = await window.db.functions.invoke("investor-subscription", {
        body: { action: "verify", reference },
      });
      if (error) throw new Error(data?.error || await functionErrorMessage(error));
      if (data?.status !== "success" || !data?.ends_at) {
        throw new Error(data?.error || "Payment is not confirmed yet. Please retry shortly.");
      }

      const expiry = new Date(data.ends_at);
      setCheckoutStatus(
        modal,
        `Payment verified. Investor Intelligence is active until ${expiry.toLocaleDateString()}. Refreshing your portal…`,
      );
      url.searchParams.delete("subscription_payment");
      url.searchParams.delete("reference");
      url.searchParams.delete("trxref");
      window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
      window.setTimeout(() => window.location.reload(), 1800);
    } catch (error) {
      console.error("Could not verify investor subscription payment:", error);
      setCheckoutStatus(modal, error.message || "Could not verify your payment. Please retry.", true);
    }
  }

  document.addEventListener("click", event => {
    const link = event.target.closest('a[href^="subscribe.html"]');
    if (!link || document.body?.dataset.portal !== "investor") return;
    event.preventDefault();
    openSubscriptionModal({ role: "investor" });
  });
  document.addEventListener("DOMContentLoaded", verifySubscriptionReturn);
  window.RMRDCSubscriptionUI = { open: openSubscriptionModal };
})();
