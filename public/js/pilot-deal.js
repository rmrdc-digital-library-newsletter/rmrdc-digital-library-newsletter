(() => {
  const status = document.getElementById("pilotDealStatus");
  const content = document.getElementById("pilotDealContent");
  if (!status || !content) return;

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const params = new URLSearchParams(window.location.search);
  const dealId = params.get("deal");

  function showUnavailable(message) {
    status.textContent = message;
    status.hidden = false;
  }

  function mediaFor(deal) {
    return window.RMRDCPilotMedia?.forDeal(deal) || {
      src: "/images/pilot-plants/fallback.svg",
      alt: `Illustrative placeholder for ${deal.title}.`,
      note: ""
    };
  }

  function renderDeal(deal) {
    const media = mediaFor(deal);
    document.title = `${deal.title} | RMRDC Pilot Deal & Data Room`;
    content.innerHTML = `
      <header class="pilot-deal-hero">
        <div class="pilot-deal-hero-copy">
          <span class="pilot-sector-tag">${escapeHtml(deal.sector)}</span>
          <h2>${escapeHtml(deal.title)}</h2>
          <p class="pilot-deal-patent">Patent reference: ${escapeHtml(deal.patent)}</p>
        </div>
        <figure class="pilot-deal-hero-media">
          <img data-pilot-image src="${escapeHtml(media.src)}" alt="${escapeHtml(media.alt)}"/>
        </figure>
      </header>
      <div class="pilot-deal-metric-grid" aria-label="Opportunity metrics">
        <div class="pilot-deal-metric"><span>Estimated CapEx</span><strong>${escapeHtml(deal.capex)}</strong></div>
        <div class="pilot-deal-metric"><span>Gross Margin</span><strong>${escapeHtml(deal.margin)}</strong></div>
        <div class="pilot-deal-metric"><span>Estimated Payback</span><strong>${escapeHtml(deal.payback)}</strong></div>
      </div>
      <div class="pilot-deal-sections">
        <section class="pilot-deal-panel" aria-labelledby="pilotDealOverview">
          <h3 id="pilotDealOverview">Opportunity overview</h3>
          <dl class="pilot-deal-detail-list">
            <div class="pilot-deal-detail"><span>Sector</span><strong>${escapeHtml(deal.sector)}</strong></div>
            <div class="pilot-deal-detail"><span>Location</span><strong>${escapeHtml(deal.state)}</strong></div>
            <div class="pilot-deal-detail"><span>Deal structure</span><strong>${escapeHtml(deal.dealStructure)}</strong></div>
            <div class="pilot-deal-detail"><span>Input to output</span><strong>${escapeHtml(deal.ioRatio)}</strong></div>
            <div class="pilot-deal-detail"><span>Buyer / validation status</span><strong>${escapeHtml(deal.loiStatus)}</strong></div>
          </dl>
        </section>
        <section class="pilot-deal-panel" id="investor-data-room" aria-labelledby="pilotDealRoomTitle">
          <h3 id="pilotDealRoomTitle">Investor data room</h3>
          <ul class="pilot-deal-files">
            <li><span aria-hidden="true">▣</span> Lab assays <strong>Locked</strong></li>
            <li><span aria-hidden="true">▣</span> Five-year financial model <strong>Locked</strong></li>
            <li><span aria-hidden="true">▣</span> Equipment quotes <strong>Locked</strong></li>
            <li><span aria-hidden="true">▣</span> Buyer letters of intent <strong>Locked</strong></li>
          </ul>
          <p class="pilot-deal-access-note">The categorized Data Room preview is restricted to RMRDC administrators and editors.</p>
          <a class="pilot-deal-access-link" href="/admin/pilot-data-room.html?deal=${encodeURIComponent(deal.id)}">View Data Room</a>
        </section>
      </div>`;
    status.hidden = true;
    content.hidden = false;
    window.RMRDCPilotMedia?.bindImages(content);
  }

  async function loadDeal() {
    if (!dealId) {
      showUnavailable("Choose a pilot opportunity from the directory to view its details.");
      return;
    }

    const response = await fetch("/api/rmrdc-pilot-data", {
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    if (!response.ok) throw new Error(`Pilot opportunity request failed (${response.status}).`);
    const data = await response.json();
    if (!Array.isArray(data?.pilotDeals)) throw new Error("Pilot opportunity data is unavailable.");
    const deal = data.pilotDeals.find(item => item.id === dealId);
    if (!deal) {
      showUnavailable("That RMRDC pilot opportunity could not be found.");
      return;
    }
    renderDeal(deal);
  }

  loadDeal().catch(error => {
    console.error("Could not load the RMRDC pilot opportunity:", error);
    showUnavailable("Opportunity details could not be loaded. Please try again later.");
  });
})();
