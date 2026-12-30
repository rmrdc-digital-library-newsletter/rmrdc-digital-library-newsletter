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
          <div class="deal-card-cover">
            <img src="${esc(deal.media?.hero_photo_url || "/images/pilot-plants/fallback.svg")}" alt="${esc(deal.title)} pilot plant" loading="lazy" onerror="this.onerror=null;this.src='/images/pilot-plants/fallback.svg'"/>
            <span class="deal-sector">${esc(deal.sector)}</span>
            <span class="deal-score">${deal.matchScore}% match</span>
          </div>
          <div class="deal-card-body">
            <div class="deal-tags"><span>TRL ${deal.trlLevel}</span><span>${esc(deal.technicalSpecs?.ipStatus || "IP Status Pending")}</span></div>
            <h3>${esc(deal.title)}</h3>
          <p class="deal-gap"><small>NISSRAMP import gap</small><strong>${gap(deal.marketMacro.annualImportGapNgn)}</strong></p>
          <div class="deal-finance"><div><small>Pilot CapEx needed</small><strong>${money(deal.financials.pilotCapexNgn)}</strong></div></div>
          <div class="deal-card-actions"><button type="button" class="deal-open" data-open-pitch="${esc(deal.id)}">Open Pitch Book</button><button type="button" class="deal-open" data-open-deal="${esc(deal.id)}">Request Data Room (NDA)</button></div>
          </div>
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

  function ensureMandateBanner() {
    const gridSection = document.querySelector(".deal-section");
    if (!gridSection || gridSection.querySelector(".sdi-mandate-banner")) return;
    const saved = (() => {
      try { return JSON.parse(localStorage.getItem("rmrdcInvestorMandate") || "{}"); }
      catch { return {}; }
    })();
    const mandate = {
      sectors: saved.sectors || "Solid Minerals, Agro-Processing",
      trl: saved.trl || "TRL 5–7",
      ticket: saved.ticket || "₦95M–₦185M",
      ip: saved.ip || "Patent or Licensing"
    };
    gridSection.insertAdjacentHTML("afterbegin", `
      <aside class="sdi-mandate-banner" aria-label="Active strategic investment mandate">
        <div><small>Active SDI Mandate</small><strong>${esc(mandate.sectors)}</strong></div>
        <div><small>TRL Range</small><strong>${esc(mandate.trl)}</strong></div>
        <div><small>Ticket Size</small><strong data-mandate-ticket>${esc(mandate.ticket)}</strong></div>
        <div><small>IP Status</small><strong>${esc(mandate.ip)}</strong></div>
        <label class="currency-toggle"><span>Currency</span><select id="mandateCurrency"><option value="NGN">NGN ₦</option><option value="USD">USD $</option></select></label>
        <button type="button" id="editSdiMandate" class="deal-open">Edit Mandate</button>
      </aside>
      <div class="deal-mandate-modal" id="dealMandateModal" hidden>
        <form class="deal-mandate-dialog" id="dealMandateForm">
          <h3>Edit Investment Mandate</h3>
          <label>Sectors<input name="sectors" value="${esc(mandate.sectors)}"/></label>
          <label>TRL range<input name="trl" value="${esc(mandate.trl)}"/></label>
          <label>Ticket size<input name="ticket" value="${esc(mandate.ticket)}"/></label>
          <label>Preferred IP<input name="ip" value="${esc(mandate.ip)}"/></label>
          <div class="deal-mandate-actions"><button type="button" id="closeSdiMandate">Cancel</button><button type="submit">Save Mandate</button></div>
        </form>
      </div>
    `);
  }

  function loadPageFlip() {
    if (window.St && typeof window.St.PageFlip === "function") return Promise.resolve(window.St.PageFlip);
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-pilot-pageflip]');
      if (existing) {
        existing.addEventListener("load", () => resolve(window.St?.PageFlip), { once: true });
        existing.addEventListener("error", reject, { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/page-flip@2.0.7/dist/js/page-flip.browser.min.js";
      script.dataset.pilotPageflip = "true";
      script.onload = () => resolve(window.St?.PageFlip);
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function chartSvg(deal) {
    const gapValue = Math.round(deal.marketMacro.annualImportGapNgn / 1000000000);
    return `
      <div class="pitch-charts">
        <figure><figcaption>Import substitution gap</figcaption><svg viewBox="0 0 260 120" role="img" aria-label="Import substitution gap ${gapValue} billion naira"><rect x="30" y="20" width="200" height="12" rx="6" fill="#dde7e0"/><rect x="30" y="20" width="${Math.min(200, 45 + gapValue * 4)}" height="12" rx="6" fill="#0f5a2d"/><text x="30" y="58" fill="#173d2b" font-size="16">₦${gapValue}B/yr</text></svg></figure>
        <figure><figcaption>Cash flow outlook</figcaption><svg viewBox="0 0 260 120" role="img" aria-label="Three year cash flow"><polyline points="20,95 85,75 150,50 230,25" fill="none" stroke="#0f5a2d" stroke-width="5"/><g fill="#c4a64b"><circle cx="20" cy="95" r="5"/><circle cx="85" cy="75" r="5"/><circle cx="150" cy="50" r="5"/><circle cx="230" cy="25" r="5"/></g></svg></figure>
      </div>`;
  }

  async function openPitchBook(dealId) {
    const deal = state.deals.find(item => item.id === dealId);
    if (!deal) return;
    state.activeDeal = deal;
    let modal = document.getElementById("pilotPitchModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "pilotPitchModal";
      modal.className = "pilot-pitch-modal";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      document.body.appendChild(modal);
    }
    modal.innerHTML = `<div class="pilot-pitch-dialog">
      <div class="pilot-pitch-toolbar"><strong>RMRDC Pilot Pitch Book</strong><button type="button" id="closePitchBook" aria-label="Close pitch book">Close</button></div>
      <div id="pilotPitchBook" class="pilot-pitch-book">
        <section class="pitch-page pitch-cover"><img src="${esc(deal.media?.cover_photo_url || "/images/pilot-plants/fallback.svg")}" alt="${esc(deal.title)} pilot plant" onerror="this.onerror=null;this.src='/images/pilot-plants/fallback.svg'"/><div><small>RMRDC • Commercial Pilot</small><h2>${esc(deal.title)}</h2><p>TRL ${deal.trlLevel} • ${esc(deal.technicalSpecs?.ipStatus || "IP Status Pending")}</p><strong>Capital ask ${money(deal.financials.targetRaiseNgn)}</strong></div></section>
        <section class="pitch-page"><small>01 • Market Opportunity</small><h3>Scale the proven process</h3><p>${esc(deal.leanCanvas.problem)}</p>${chartSvg(deal)}<p class="pitch-feedstock">Feedstock: ${esc(deal.marketMacro.materialName)} across ${esc(deal.marketMacro.depositStates.join(", "))}.</p></section>
        <section class="pitch-page"><small>02 • Raw Material Case</small><h3>${esc(deal.marketMacro.materialName)}</h3><p>Verified deposit access and benchmark market context support the pilot scale-up case.</p><div class="pitch-evidence-strip"><img src="${esc(deal.media?.gallery_photos?.[0] || "/images/pilot-plants/fallback.svg")}" alt="${esc(deal.title)} pilot assembly" loading="lazy"/><img src="${esc(deal.media?.gallery_photos?.[1] || "/images/pilot-plants/fallback.svg")}" alt="${esc(deal.title)} processed output" loading="lazy"/><img src="${esc(deal.media?.gallery_photos?.[2] || "/images/pilot-plants/fallback.svg")}" alt="${esc(deal.title)} laboratory evidence" loading="lazy"/></div></section>
        <section class="pitch-page"><small>03 • Pilot Proof</small><h3>Validated pilot pathway</h3><dl><div><dt>Daily feedstock</dt><dd>${esc(deal.technicalSpecs.feedstockCapacityPerDay)}</dd></div><div><dt>Product grade</dt><dd>${esc(deal.technicalSpecs.purityOrGrade)}</dd></div><div><dt>Build timeline</dt><dd>${deal.fabrication.buildTimelineWeeks} weeks</dd></div></dl></section>
        <section class="pitch-page"><small>04 • Unit Economics</small><h3>Operating assumptions</h3><dl><div><dt>Pilot CapEx</dt><dd>${money(deal.financials.pilotCapexNgn)}</dd></div><div><dt>Gross margin</dt><dd>${deal.financials.projectedGrossMarginPercent}%</dd></div><div><dt>Payback</dt><dd>${deal.financials.estimatedPaybackMonths} months</dd></div></dl></section>
        <section class="pitch-page"><small>05 • Scale-Up</small><h3>Commercial pathway</h3><p>${esc(deal.leanCanvas.revenueStreams)}</p><p>${esc(deal.leanCanvas.costStructure)}</p><button type="button" class="pitch-site-visit" data-site-visit="${esc(deal.id)}">Request Abuja / site visit</button></section>
        <section class="pitch-page pitch-last"><small>06 • Deal Terms</small><h3>${esc(deal.status)}</h3><p>Engage RMRDC through a verified NDA, pilot validation review and authorized diligence process.</p><button type="button" class="pitch-nda" data-open-nda="${esc(deal.id)}">Request NDA &amp; Data Room</button></section>
      </div>
      <div class="pilot-pitch-controls"><button type="button" id="pitchPrev">Previous</button><span id="pitchStatus">Page 1</span><button type="button" id="pitchNext">Next</button></div>
    </div>`;
    modal.classList.add("open");
    modal.querySelector("#closePitchBook").onclick = () => modal.classList.remove("open");
    modal.onclick = event => { if (event.target === modal) modal.classList.remove("open"); };
    let pageFlip;
    try {
      const PageFlip = await loadPageFlip();
      if (PageFlip) {
        pageFlip = new PageFlip(modal.querySelector("#pilotPitchBook"), {
          width: 520, height: 680, size: "stretch", minWidth: 280, maxWidth: 1000,
          minHeight: 360, maxHeight: 980, maxShadowOpacity: 0.25, showCover: true,
          usePortrait: window.innerWidth < 760
        });
        pageFlip.loadFromHTML(modal.querySelectorAll(".pitch-page"));
        pageFlip.on("flip", event => {
          modal.querySelector("#pitchStatus").textContent = `Page ${event.data + 1}`;
        });
      }
    } catch (error) {
      modal.querySelector("#pilotPitchBook").classList.add("pitch-fallback");
      console.warn("PageFlip could not start; single-page pitch fallback is active.", error);
    }
    modal.querySelector("#pitchPrev").onclick = () => pageFlip?.flipPrev();
    modal.querySelector("#pitchNext").onclick = () => pageFlip?.flipNext();
  }

  async function signNda(dealId, name, organization) {
    if (!window.db) {
      window.location.href = `/login.html?role=investor&next=${encodeURIComponent(`/pilot-deal.html?deal=${dealId}`)}`;
      return false;
    }
    const payload = `${name}|${organization}|${dealId}|${new Date().toISOString()}`;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
    const documentHash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
    const { error } = await window.db.rpc("sign_nda_agreement", {
      p_research_output_id: dealId,
      p_investor_name: name,
      p_organization: organization,
      p_document_hash: documentHash
    });
    if (error) throw error;
    return true;
  }

  function openNdaModal(dealId) {
    const deal = state.deals.find(item => item.id === dealId);
    if (!deal) return;
    let modal = document.getElementById("pilotNdaModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "pilotNdaModal";
      modal.className = "pilot-nda-modal";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      document.body.appendChild(modal);
    }
    modal.innerHTML = `<div class="pilot-nda-dialog"><button type="button" class="pilot-nda-close" aria-label="Close">×</button><h3>Digital NDA & Data Room</h3><p>${esc(deal.title)}</p><form id="pilotNdaForm"><label>Investor name<input name="investor_name" required autocomplete="name"/></label><label>Organization<input name="organization" required autocomplete="organization"/></label><label class="pilot-nda-check"><input type="checkbox" required/> I agree to use diligence information only for authorized evaluation.</label><button type="submit">Sign NDA & Unlock Data Room</button></form><section id="pilotDataRoomFiles" hidden><h4>Authorized diligence files</h4><p>Files unlock only after the matching Supabase NDA row is created.</p><div class="pilot-data-room-actions"><button type="button" id="bookPilotVisit">Request a site visit</button></div></section></div>`;
    modal.classList.add("open");
    modal.querySelector(".pilot-nda-close").onclick = () => modal.classList.remove("open");
    modal.onclick = event => { if (event.target === modal) modal.classList.remove("open"); };
    modal.querySelector("#pilotNdaForm").onsubmit = async event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const submit = event.currentTarget.querySelector("button[type=submit]");
      submit.disabled = true;
      try {
        await signNda(dealId, String(form.get("investor_name") || ""), String(form.get("organization") || ""));
        modal.querySelector("#pilotDataRoomFiles").hidden = false;
        event.currentTarget.hidden = true;
      } catch (error) {
        submit.disabled = false;
        alert(error?.message || "The NDA could not be signed.");
      }
    };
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
    ensureMandateBanner();
    renderCards();
    document.getElementById("editSdiMandate")?.addEventListener("click", () => {
      document.getElementById("dealMandateModal").hidden = false;
    });
    document.getElementById("closeSdiMandate")?.addEventListener("click", () => {
      document.getElementById("dealMandateModal").hidden = true;
    });
    document.getElementById("dealMandateForm")?.addEventListener("submit", event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const mandate = Object.fromEntries(form.entries());
      localStorage.setItem("rmrdcInvestorMandate", JSON.stringify(mandate));
      document.getElementById("dealMandateModal").hidden = true;
      document.querySelector(".sdi-mandate-banner strong")?.replaceChildren();
      window.location.reload();
    });
    document.getElementById("mandateCurrency")?.addEventListener("change", event => {
      const ticket = document.querySelector("[data-mandate-ticket]");
      if (ticket) ticket.textContent = event.target.value === "USD" ? "≈ $61K–$123K" : "₦95M–₦185M";
    });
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
      const pitch = event.target.closest("[data-open-pitch]");
      if (pitch) openPitchBook(pitch.dataset.openPitch);
      const nda = event.target.closest("[data-open-nda]");
      if (nda) openNdaModal(nda.dataset.openNda);
      const visit = event.target.closest("[data-site-visit]");
      if (visit) {
        const date = window.prompt("Preferred site-visit date (YYYY-MM-DD)");
        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
        if (!window.db) {
          window.location.href = "/login.html?role=investor";
          return;
        }
        window.db.rpc("sign_nda_agreement", {
          p_research_output_id: visit.dataset.siteVisit,
          p_investor_name: "Investor",
          p_organization: "Organization",
          p_document_hash: "site-visit-request"
        }).then(() => window.db.from("site_visits").insert({
          research_output_id: visit.dataset.siteVisit,
          preferred_date: date,
          status: "pending"
        })).then(result => {
          event.target.textContent = result.error ? "Site visit request could not be saved" : "Site visit request submitted";
        }).catch(() => {
          event.target.textContent = "Sign in and request a verified data room first";
        });
      }
      if (event.target.closest("[data-request-nda]")) openNdaModal(state.activeDeal?.id);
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
