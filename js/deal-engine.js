(function () {
  const state = { deals: [], activeDeal: null };

  const money = value => "₦" + Number(value || 0).toLocaleString("en-NG");
  const gap = value => "₦" + (Number(value || 0) / 1000000000).toFixed(1) + "B/yr";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

  function LeanCanvasGrid(deal) {
    const canvas = deal.leanCanvas;
    return `<div class="lean-canvas" aria-label="Lean Canvas">
      <article><span>01</span><h4>Problem</h4><p>${esc(canvas.problem)}</p></article>
      <article><span>02</span><h4>Solution</h4><p>${esc(canvas.solution)}</p></article>
      <article><span>03</span><h4>Key Metrics</h4><p>${esc(canvas.keyMetrics)}</p></article>
      <article><span>04</span><h4>Unique Value Proposition</h4><p>${esc(canvas.uniqueValueProp)}</p></article>
      <article><span>05</span><h4>Unfair Advantage</h4><p>${esc(canvas.unfairAdvantage)}</p></article>
      <article><span>06</span><h4>Channels</h4><p>${esc(canvas.channels)}</p></article>
      <article><span>07</span><h4>Customer Segments</h4><p>${esc(canvas.customerSegments)}</p></article>
      <article><span>08</span><h4>Cost Structure</h4><p>${esc(canvas.costStructure)}</p></article>
      <article><span>09</span><h4>Revenue Streams</h4><p>${esc(canvas.revenueStreams)}</p></article>
    </div>`;
  }

  function renderCards() {
    document.querySelectorAll("[data-deals-grid]").forEach(grid => {
      grid.innerHTML = state.deals.map(deal => `
        <article class="deal-card" tabindex="0" data-deal-id="${esc(deal.id)}" data-recommender-title="${esc(deal.title)}">
          <div class="deal-card-top">
            <span class="deal-sector">${esc(deal.sector)}</span>
            <span class="deal-score">${deal.matchScore}% match</span>
          </div>
          <h3>${esc(deal.title)}</h3>
          <div class="deal-tags"><span>HS ${esc(deal.hsCode)}</span><span>TRL ${deal.trlLevel}</span></div>
          <p class="deal-gap"><small>NISSRAMP import gap</small><strong>${gap(deal.marketMacro.annualImportGapNgn)}</strong></p>
          <div class="deal-finance"><div><small>Pilot CapEx needed</small><strong>${money(deal.financials.pilotCapexNgn)}</strong></div></div>
          <div class="deal-card-actions"><span class="quoted-badge">✓ Fabricator Quoted</span><button type="button" class="deal-open" data-open-deal="${esc(deal.id)}" data-recommender-title="${esc(deal.title)}">View Deal Room &amp; Lean Canvas →</button></div>
        </article>`).join("");
    });
  }

  function tabContent(deal, tab) {
    if (tab === "technical") return `
      <div class="deal-detail-grid">
        <article><span>Material</span><h4>${esc(deal.marketMacro.materialName)}</h4></article>
        <article><span>Purity / grade</span><h4>${esc(deal.technicalSpecs.purityOrGrade)}</h4></article>
        <article><span>Daily feedstock capacity</span><h4>${esc(deal.technicalSpecs.feedstockCapacityPerDay)}</h4></article>
        <article><span>Verified deposit states</span><h4>${esc(deal.marketMacro.depositStates.join(", "))}</h4></article>
        <article><span>NISSRAMP HS context</span><h4>HS ${esc(deal.hsCode)} • ${esc(deal.marketMacro.benchmarkPrice)}</h4></article>
        <article><span>IP status</span><h4>${esc(deal.technicalSpecs.ipStatus)}</h4></article>
      </div>`;
    if (tab === "fabrication") return `
      <div class="fabrication-layout">
        <div><p class="detail-kicker">Linked fabricator</p><h3>${esc(deal.fabrication.fabricatorName)}</h3><span class="quoted-badge">✓ Verified CapEx quote</span></div>
        <div class="fabrication-kpis"><article><small>Build timeline</small><strong>${deal.fabrication.buildTimelineWeeks} weeks</strong></article><article><small>Power requirement</small><strong>${deal.fabrication.powerRequirementKw} kW</strong></article><article><small>Verified quote</small><strong>${money(deal.fabrication.capexQuoteNgn)}</strong></article></div>
        <div class="equipment-list"><p class="detail-kicker">Itemized equipment</p>${deal.fabrication.equipmentList.map(item => `<div><span>✓</span>${esc(item)}</div>`).join("")}</div>
      </div>`;
    if (tab === "vault") return `
      <div class="vault-layout">
        <div class="vault-docs"><p class="detail-kicker">NDA-gated due diligence vault</p>${deal.technicalSpecs.dueDiligenceDocs.map(doc => `<div><span class="lock-icon">⌑</span><strong>${esc(doc)}</strong><button type="button" data-request-nda="${esc(doc)}">Request NDA Access</button></div>`).join("")}</div>
        <aside class="deal-actions"><p class="detail-kicker">Investor actions</p><button type="button" id="tripartiteCall">Schedule Tripartite Call</button><button type="button" id="coInvestment">Express Co-Investment Interest</button></aside>
      </div>`;
    return `<div class="deal-kpis">
      <article><small>Pilot CapEx</small><strong>${money(deal.financials.pilotCapexNgn)}</strong></article>
      <article><small>Target Margin</small><strong>${deal.financials.projectedGrossMarginPercent}%</strong></article>
      <article><small>Payback Period</small><strong>${deal.financials.estimatedPaybackMonths} months</strong></article>
      <article><small>NISSRAMP Import Gap</small><strong>${gap(deal.marketMacro.annualImportGapNgn)}</strong></article>
    </div>${LeanCanvasGrid(deal)}`;
  }

  function openDealRoom(dealId) {
    const deal = state.deals.find(item => item.id === dealId);
    if (!deal) return;
    state.activeDeal = deal;
    let modal = document.getElementById("dealRoomModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "dealRoomModal";
      modal.className = "deal-room-modal";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      document.body.appendChild(modal);
    }
    modal.innerHTML = `<div class="deal-room-dialog">
      <div class="deal-room-header"><div><span class="detail-kicker">Investor Deal Room • ${esc(deal.status)}</span><h2>${esc(deal.title)}</h2></div><button type="button" class="deal-room-close" aria-label="Close deal room">×</button></div>
      <nav class="deal-room-tabs" aria-label="Deal room sections">
        <button type="button" class="active" data-tab="summary">Executive Summary</button>
        <button type="button" data-tab="technical">Technical &amp; Market</button>
        <button type="button" data-tab="fabrication">Pilot Plant &amp; Quote</button>
        <button type="button" data-tab="vault">Due Diligence Vault</button>
      </nav>
      <div class="deal-room-body" id="dealRoomBody">${tabContent(deal, "summary")}</div>
    </div>`;
    modal.classList.add("open");
    modal.querySelector(".deal-room-close").onclick = closeDealRoom;
    modal.onclick = event => { if (event.target === modal) closeDealRoom(); };
    modal.querySelectorAll("[data-tab]").forEach(button => button.onclick = () => {
      modal.querySelectorAll("[data-tab]").forEach(tab => tab.classList.remove("active"));
      button.classList.add("active");
      modal.querySelector("#dealRoomBody").innerHTML = tabContent(deal, button.dataset.tab);
    });
  }

  function closeDealRoom() { document.getElementById("dealRoomModal")?.classList.remove("open"); }

  async function init() {
    try {
      const response = await fetch("/data/deals.json", { cache: "no-store" });
      if (!response.ok) throw new Error("Deal data unavailable");
      state.deals = await response.json();
    } catch (error) {
      console.warn(error);
      state.deals = [];
    }
    renderCards();
    if (document.body.dataset.portal === "fabricator") {
      const fabricationModal = document.getElementById("fabricationModal");
      const formGrid = fabricationModal?.querySelector(".form-grid");
      if (formGrid && !formGrid.querySelector("[name='equipment_list']")) {
        formGrid.insertAdjacentHTML("beforeend", `<div class="form-field full"><label>Itemized equipment list (160 chars max)<textarea name="equipment_list" maxlength="160" required placeholder="Dryer, hot press, trimming line"></textarea></label></div><div class="form-field"><label>Power requirement (kW)<input name="power_requirement_kw" type="number" min="1" required /></label></div><div class="form-field"><label>Build timeline (weeks)<input name="build_timeline_weeks" type="number" min="1" required /></label></div><div class="form-field"><label>Verified CapEx quote (₦)<input name="capex_quote_ngn" type="number" min="0" required /></label></div><div class="form-field"><label>Quote verification<select name="quote_verified"><option value="true">Verified</option><option value="false">Pending verification</option></select></label></div>`);
      }
    }
    document.addEventListener("click", event => {
      const opener = event.target.closest("[data-open-deal]");
      if (opener) openDealRoom(opener.dataset.openDeal);
      if (event.target.closest("[data-deal-id]") && event.target.closest("[data-deal-id]") === event.target.closest(".deal-card") && !event.target.closest("button")) {
        openDealRoom(event.target.closest("[data-deal-id]").dataset.dealId);
      }
      if (event.target.closest("[data-request-nda]")) {
        event.target.closest("[data-request-nda]").textContent = "NDA Request Submitted";
        event.target.closest("[data-request-nda]").disabled = true;
      }
      if (event.target.id === "tripartiteCall") event.target.textContent = "Tripartite Call Request Submitted";
      if (event.target.id === "coInvestment") event.target.textContent = "Co-Investment Interest Recorded";
    });
  }

  window.RMRDCLeanCanvas = { render: LeanCanvasGrid };
  window.RMRDCDealEngine = { open: openDealRoom, close: closeDealRoom, getDeals: () => state.deals };
  document.addEventListener("DOMContentLoaded", init);
})();
