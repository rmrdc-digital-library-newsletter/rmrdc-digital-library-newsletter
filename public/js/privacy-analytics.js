(() => {
  const GA_MEASUREMENT_ID = "G-0KQ71E7PDN";
  const disabledAnalytics = Object.freeze({ track: () => {} });
  const privatePath = /^\/(?:admin(?:\/|$)|api(?:\/|$)|auth(?:\/|$)|dashboard(?:\/|\.|$)|user-dashboard\.html$|login\.html$|subscribe\.html$|reset-password\.html$|raw-materials\/admin\.html$|dealroom-(?:fabricator|investor|researcher)\.html$|library-user-portal\.html$)/i;
  const allowedEvents = new Set([
    "view_patent",
    "open_data_room",
    "download_publication",
    "ask_ai_librarian",
    "search_catalog"
  ]);

  window.RMRDCAnalytics = disabledAnalytics;
  if (!/^G-[A-Z0-9]{6,}$/.test(GA_MEASUREMENT_ID) ||
      GA_MEASUREMENT_ID === "G-XXXXXXXXXX" || privatePath.test(window.location.pathname)) {
    return;
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag("js", new Date());
  const safePageLocation = `${window.location.origin}${window.location.pathname}`;
  window.gtag("config", GA_MEASUREMENT_ID, {
    send_page_view: false,
    client_storage: "none",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    anonymize_ip: true,
    page_location: safePageLocation,
    page_title: "RMRDC Research-to-Industry Intelligence Platform"
  });
  window.gtag("event", "page_view", {
    page_location: safePageLocation,
    page_path: window.location.pathname,
    page_title: "RMRDC Research-to-Industry Intelligence Platform"
  });

  window.RMRDCAnalytics = Object.freeze({
    track(eventName) {
      if (allowedEvents.has(eventName)) window.gtag("event", eventName);
    }
  });

  if (/^\/patents\/\d+\.html$/i.test(window.location.pathname)) {
    window.RMRDCAnalytics.track("view_patent");
  }

  let searchTimer;
  document.addEventListener("input", event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) ||
        !input.matches('input[type="search"], [data-analytics-search]') ||
        !input.value.trim()) return;
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      window.RMRDCAnalytics.track("search_catalog");
    }, 900);
  });

  document.addEventListener("submit", event => {
    const form = event.target;
    if (form instanceof HTMLFormElement &&
        (form.id === "aiChatForm" || form.id === "viewerAiForm")) {
      window.RMRDCAnalytics.track("ask_ai_librarian");
    }
  });

  const gaScript = document.createElement("script");
  gaScript.async = true;
  gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
  document.head.append(gaScript);
})();
