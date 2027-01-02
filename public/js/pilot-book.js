(() => {
  let stage = document.getElementById("pilotBookStage");
  const shell = document.querySelector(".pilot-book-shell");
  const title = document.querySelector("[data-pilot-book-title]");
  const status = document.querySelector("[data-book-status]");
  const position = document.querySelector("[data-book-position]");
  const previous = document.querySelector("[data-book-prev]");
  const next = document.querySelector("[data-book-next]");
  if (!stage || !shell || !title || !status || !position || !previous || !next) return;

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const dealId = new URLSearchParams(window.location.search).get("deal");
  let pageFlip;
  let pageFlipConstructor;
  let loadedDeal;
  let resizeTimer;
  let currentPageIndex = 0;

  function mediaFor(deal) {
    return window.RMRDCPilotMedia?.forDeal(deal) || {
      src: "/images/pilot-plants/fallback.svg",
      alt: `Illustrative placeholder for ${deal.title}.`,
      note: ""
    };
  }

  function cataloguePageMarkup(opportunity) {
    return `
      <section class="pilot-book-page pilot-book-page-cover">
        <div class="pilot-book-cover-image investor-opportunity-cover" aria-hidden="true">
          <span>RMRDC</span><small>RESEARCH TO INDUSTRY</small>
        </div>
        <div class="pilot-book-cover-copy">
          <small>Investor Opportunity Brief</small>
          <h2>${escapeHtml(opportunity.title)}</h2>
          <p>${escapeHtml(opportunity.sector)}</p>
        </div>
      </section>
      <section class="pilot-book-page">
        <small>01 · Opportunity</small>
        <h2>Directory summary</h2>
        <dl>
          <div><dt>Sector</dt><dd>${escapeHtml(opportunity.sector)}</dd></div>
          <div><dt>Raw materials</dt><dd>${escapeHtml(opportunity.material)}</dd></div>
          <div><dt>Technology readiness</dt><dd>${escapeHtml(opportunity.trl)}</dd></div>
          <div><dt>IP status</dt><dd>${escapeHtml(opportunity.ip)}</dd></div>
        </dl>
        <p class="pilot-book-note">This summary reflects information shown in the investor opportunity listing.</p>
      </section>
      <section class="pilot-book-page">
        <small>02 · Market & access</small>
        <h2>Investor listing signals</h2>
        <dl>
          <div><dt>Access tier</dt><dd>${escapeHtml(opportunity.access)}</dd></div>
          <div><dt>Market signal</dt><dd>${escapeHtml(opportunity.market)}</dd></div>
          <div><dt>Displayed match</dt><dd>${escapeHtml(opportunity.match)}</dd></div>
          <div><dt>Opportunity</dt><dd>${escapeHtml(opportunity.title)}</dd></div>
        </dl>
        <p class="pilot-book-note">The displayed match is an investor-listing indicator, not a guarantee of investment suitability.</p>
      </section>
      <section class="pilot-book-page">
        <small>03 · Evidence</small>
        <h2>Validate before diligence</h2>
        <p>The public listing does not provide enough evidence to validate production capacity, financial assumptions, supply availability, or commercial performance.</p>
        <p>Request approved RMRDC documentation to review technical, market, supply-chain, and IP evidence.</p>
      </section>
      <section class="pilot-book-page">
        <small>04 · Access</small>
        <h2>Request the approved brief</h2>
        <p>Additional opportunity details should be released only through the appropriate RMRDC review and access process.</p>
        <ul class="pilot-book-file-list">
          <li><span>Technical and production evidence</span><strong>Request access</strong></li>
          <li><span>Financial and market assumptions</span><strong>Request access</strong></li>
          <li><span>IP and supply-chain records</span><strong>Request access</strong></li>
        </ul>
      </section>
      <section class="pilot-book-page">
        <small>05 · Next step</small>
        <h2>Continue your review</h2>
        <p>Return to the Investor Portal to compare opportunities and submit a request for validated information.</p>
        <a class="pilot-book-data-link" href="/investor-portal.html#discover">Back to investor opportunities</a>
        <p class="pilot-book-note">No additional technical or financial claims are made in this public summary.</p>
      </section>`;
  }

  function pageMarkup(deal) {
    if (deal.kind === "investor-opportunity") return cataloguePageMarkup(deal);
    const media = mediaFor(deal);
    const dealUrl = `/admin/pilot-data-room.html?deal=${encodeURIComponent(deal.id)}`;
    return `
      <section class="pilot-book-page pilot-book-page-cover">
        <div class="pilot-book-cover-image">
          <img data-pilot-image src="${escapeHtml(media.src)}" alt="${escapeHtml(media.alt)}"/>
        </div>
        <div class="pilot-book-cover-copy">
          <small>${escapeHtml(deal.patent)}</small>
          <h2>${escapeHtml(deal.title)}</h2>
          <p>${escapeHtml(deal.sector)} · ${escapeHtml(deal.state)}</p>
        </div>
      </section>
      <section class="pilot-book-page">
        <small>01 · Opportunity</small>
        <h2>Project overview</h2>
        <p>A public summary of this RMRDC commercial pilot opportunity.</p>
        <dl>
          <div><dt>Sector</dt><dd>${escapeHtml(deal.sector)}</dd></div>
          <div><dt>Location</dt><dd>${escapeHtml(deal.state)}</dd></div>
          <div><dt>Patent reference</dt><dd>${escapeHtml(deal.patent)}</dd></div>
          <div><dt>Deal structure</dt><dd>${escapeHtml(deal.dealStructure)}</dd></div>
        </dl>
      </section>
      <section class="pilot-book-page">
        <small>02 · Process</small>
        <h2>Input to output</h2>
        <p class="pilot-book-ratio">${escapeHtml(deal.ioRatio)}</p>
        <p>This process summary is taken from the public opportunity listing. Detailed engineering and operating evidence is not included in this brief.</p>
        <p class="pilot-book-note">Facility photography and operating specifications should be confirmed during authorized diligence.</p>
      </section>
      <section class="pilot-book-page">
        <small>03 · Commercial snapshot</small>
        <h2>Indicative metrics</h2>
        <div class="pilot-book-stat-grid">
          <div class="pilot-book-stat"><span>Estimated CapEx</span><strong>${escapeHtml(deal.capex)}</strong></div>
          <div class="pilot-book-stat"><span>Gross margin</span><strong>${escapeHtml(deal.margin)}</strong></div>
          <div class="pilot-book-stat"><span>Estimated payback</span><strong>${escapeHtml(deal.payback)}</strong></div>
        </div>
        <p class="pilot-book-note">Figures are shown as listed and should be independently validated.</p>
      </section>
      <section class="pilot-book-page">
        <small>04 · Validation</small>
        <h2>Current status</h2>
        <p>${escapeHtml(deal.loiStatus)}</p>
        <p>Supporting diligence files are access-controlled. This public brief does not imply that confidential documents or buyer commitments have been verified.</p>
      </section>
      <section class="pilot-book-page">
        <small>05 · Investor data room</small>
        <h2>Continue your review</h2>
        <p>Request authorized access to confidential diligence materials through the Investor Portal.</p>
        <ul class="pilot-book-file-list">
          <li><span>Laboratory reports and assays</span><strong>Restricted</strong></li>
          <li><span>Financial and operating models</span><strong>Restricted</strong></li>
          <li><span>Equipment quotes and engineering files</span><strong>Restricted</strong></li>
        </ul>
        <a class="pilot-book-data-link" href="${dealUrl}">View Data Room</a>
        <p class="pilot-book-note">Confidential files remain locked until access is authorized.</p>
      </section>`;
  }

  function loadPageFlip() {
    if (window.St && typeof window.St.PageFlip === "function") return Promise.resolve(window.St.PageFlip);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/page-flip@2.0.7/dist/js/page-flip.browser.min.js";
      script.onload = () => window.St?.PageFlip
        ? resolve(window.St.PageFlip)
        : reject(new Error("PageFlip loaded without its constructor."));
      script.onerror = () => reject(new Error("Could not load PageFlip."));
      document.head.appendChild(script);
    });
  }

  function updatePosition(pageIndex) {
    const pageCount = pageFlip?.getPageCount() || 6;
    const currentPage = Math.max(0, Math.min(pageCount - 1, pageIndex));
    currentPageIndex = currentPage;
    position.textContent = currentPage === 0
      ? `Cover · 1 of ${pageCount}`
      : `Page ${currentPage + 1} of ${pageCount}`;
    previous.disabled = currentPage === 0;
    next.disabled = currentPage >= pageCount - 1;
  }

  function initializePageFlip(PageFlip, deal, currentPage = 0) {
    if (pageFlip) {
      pageFlip.destroy();
      pageFlip = null;
      const replacement = document.createElement("div");
      replacement.className = "pilot-book-stage";
      replacement.id = "pilotBookStage";
      shell.insertBefore(replacement, document.querySelector(".pilot-book-controls"));
      stage = replacement;
    }
    stage.classList.remove("is-reading-mode");
    stage.innerHTML = pageMarkup(deal);
    window.RMRDCPilotMedia?.bindImages(stage);
    const pages = [...stage.querySelectorAll(".pilot-book-page")];
    const destinationPage = Math.max(0, Math.min(currentPage, pages.length - 1));

    const usePortrait = window.innerWidth < 760;
    if (usePortrait) {
      stage.classList.add("is-single-page-mode");
      pages.forEach((page, index) => {
        page.hidden = index !== destinationPage;
        page.classList.toggle("is-current-mobile", index === destinationPage);
      });
      pageFlip = null;
      updatePosition(destinationPage);
      return;
    }

    stage.classList.remove("is-single-page-mode");
    const stageBounds = stage.getBoundingClientRect();
    const pageWidth = Math.max(180, Math.floor(stageBounds.width / 2));
    const pageHeight = Math.max(220, Math.floor(stageBounds.height));
    pageFlip = new PageFlip(stage, {
      width: pageWidth,
      height: pageHeight,
      size: "stretch",
      minWidth: 180,
      maxWidth: 1800,
      minHeight: 220,
      maxHeight: 1800,
      maxShadowOpacity: 0.3,
      showCover: true,
      usePortrait,
      mobileScrollSupport: false,
      flippingTime: 650
    });
    pageFlip.loadFromHTML(pages);
    pageFlip.on("flip", event => updatePosition(event.data));
    if (destinationPage > 0) pageFlip.turnToPage(destinationPage);
    updatePosition(destinationPage);
  }

  function enableReadingFallback(error) {
    stage.classList.add("is-reading-mode");
    status.textContent = "Interactive page turning is unavailable. Showing the brief in reading view.";
    position.textContent = "Reading view";
    previous.hidden = true;
    next.hidden = true;
    console.warn("PageFlip could not start; readable pitch book fallback is active.", error);
  }

  async function renderBook() {
    const params = new URLSearchParams(window.location.search);
    const technology = params.get("technology")?.trim();
    if (technology) {
      const opportunity = {
        kind: "investor-opportunity",
        title: technology,
        sector: params.get("sector") || "Not listed",
        material: params.get("material") || "Not listed",
        trl: params.get("trl") || "Not listed",
        ip: params.get("ip") || "Not listed",
        access: params.get("access") || "Not listed",
        market: params.get("market") || "Not listed",
        match: params.get("match") || "Not listed"
      };
      const backLink = document.querySelector(".pilot-book-back");
      if (backLink) {
        backLink.href = "/investor-portal.html#discover";
        backLink.textContent = "Back to investor opportunities";
      }
      const brandSubtitle = document.querySelector(".pilot-book-brand small");
      if (brandSubtitle) brandSubtitle.textContent = "Investor Opportunity Brief";
      const intro = document.querySelector("[data-pilot-book-intro]");
      if (intro) intro.textContent = "Review the public listing information, then request approved RMRDC evidence.";
      title.textContent = opportunity.title;
      document.title = `${opportunity.title} | RMRDC Opportunity Brief`;
      loadedDeal = opportunity;
      stage.innerHTML = pageMarkup(opportunity);
      status.textContent = "";

      try {
        const PageFlip = await loadPageFlip();
        initializePageFlip(PageFlip, opportunity);
        pageFlipConstructor = PageFlip;
      } catch (error) {
        enableReadingFallback(error);
      }
      return;
    }

    if (!dealId) {
      status.textContent = "Choose a pilot opportunity from the directory to open its brief.";
      return;
    }

    try {
      const response = await fetch("/api/rmrdc-pilot-data", {
        headers: { Accept: "application/json" },
        cache: "no-store"
      });
      if (!response.ok) throw new Error(`Pilot opportunity request failed (${response.status}).`);
      const data = await response.json();
      if (!Array.isArray(data?.pilotDeals)) throw new Error("Pilot opportunity data is unavailable.");
      const deal = data.pilotDeals.find(item => item.id === dealId);
      if (!deal) {
        status.textContent = "That RMRDC pilot opportunity could not be found.";
        return;
      }

      title.textContent = deal.title;
      document.title = `${deal.title} | RMRDC Opportunity Brief`;
      loadedDeal = deal;
      stage.innerHTML = pageMarkup(deal);
      window.RMRDCPilotMedia?.bindImages(stage);
      status.textContent = "";

      try {
        const PageFlip = await loadPageFlip();
        initializePageFlip(PageFlip, deal);
        pageFlipConstructor = PageFlip;
      } catch (error) {
        enableReadingFallback(error);
      }
    } catch (error) {
      console.error("Could not load the RMRDC pilot brief:", error);
      status.textContent = "The opportunity brief could not be loaded. Please try again later.";
    }
  }

  previous.addEventListener("click", () => {
    if (stage.classList.contains("is-single-page-mode")) {
      initializePageFlip(pageFlipConstructor, loadedDeal, currentPageIndex - 1);
    } else {
      pageFlip?.flipPrev();
    }
  });
  next.addEventListener("click", () => {
    if (stage.classList.contains("is-single-page-mode")) {
      initializePageFlip(pageFlipConstructor, loadedDeal, currentPageIndex + 1);
    } else {
      pageFlip?.flipNext();
    }
  });
  let pointerStartX = null;
  shell.addEventListener("pointerdown", event => {
    if (stage.classList.contains("is-single-page-mode") && stage.contains(event.target)) pointerStartX = event.clientX;
  });
  shell.addEventListener("pointerup", event => {
    if (!stage.classList.contains("is-single-page-mode") || !stage.contains(event.target) || pointerStartX === null) return;
    const distance = event.clientX - pointerStartX;
    pointerStartX = null;
    if (Math.abs(distance) < 55) return;
    initializePageFlip(pageFlipConstructor, loadedDeal, currentPageIndex + (distance < 0 ? 1 : -1));
  });
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (!pageFlipConstructor || !loadedDeal) return;
      const currentPage = pageFlip?.getCurrentPageIndex() ?? currentPageIndex;
      try {
        initializePageFlip(pageFlipConstructor, loadedDeal, currentPage);
      } catch (error) {
        pageFlipConstructor = null;
        enableReadingFallback(error);
      }
    }, 160);
  }, { passive: true });
  document.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest("a, button, input, select, textarea")) return;
    if (event.key === "ArrowLeft") {
      if (stage.classList.contains("is-single-page-mode")) initializePageFlip(pageFlipConstructor, loadedDeal, currentPageIndex - 1);
      else pageFlip?.flipPrev();
    }
    if (event.key === "ArrowRight") {
      if (stage.classList.contains("is-single-page-mode")) initializePageFlip(pageFlipConstructor, loadedDeal, currentPageIndex + 1);
      else pageFlip?.flipNext();
    }
  });

  renderBook();
})();
