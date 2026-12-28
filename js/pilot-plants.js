(() => {
  if (!window.RMRDCHybridRecommender && !document.querySelector('script[data-hybrid-recommender]')) {
    const recommenderScript = document.createElement("script");
    recommenderScript.src = "js/hybrid-recommender.js";
    recommenderScript.dataset.hybridRecommender = "true";
    recommenderScript.onerror = () => console.error("Could not load the hybrid recommender.");
    document.body.append(recommenderScript);
  }
  const updateIntervalMs = 38000;
  const storageKey = "rmrdcHomepageAlertPreferences";
  const selectors = {
    mainUpdate: document.getElementById("pilotUpdateMain"),
    nextUpdates: document.getElementById("pilotUpdateNext"),
    updateDots: document.getElementById("pilotUpdateDots"),
    updatePosition: document.querySelector("[data-update-position]"),
    featureStatus: document.getElementById("pilotFeatureStatus"),
    search: document.getElementById("pilotSearch"),
    sectorFilter: document.getElementById("pilotSectorFilter"),
    capexFilter: document.getElementById("pilotCapexFilter"),
    stateFilter: document.getElementById("pilotStateFilter"),
    structureFilter: document.getElementById("pilotStructureFilter"),
    dealGrid: document.getElementById("pilotDealGrid"),
    dealCount: document.getElementById("pilotResultsCount"),
    noDeals: document.getElementById("pilotNoResults"),
    patentCatalog: document.getElementById("patentCatalogContent"),
    patentSearch: document.getElementById("patentSearch"),
    patentSector: document.getElementById("patentSectorFilter"),
    patentGrid: document.getElementById("patentCatalogGrid"),
    patentCount: document.getElementById("patentResultsCount"),
    noPatents: document.getElementById("patentNoResults"),
    drawerBackdrop: document.getElementById("pilotDrawerBackdrop"),
    drawer: document.getElementById("pilotDataRoom"),
    drawerTitle: document.getElementById("pilotDrawerTitle"),
    drawerDetails: document.getElementById("pilotDrawerDetails"),
    alertsBackdrop: document.getElementById("pilotAlertsBackdrop"),
    alertsModal: document.querySelector("#pilotAlertsBackdrop [role=dialog]"),
    alertSectors: document.getElementById("pilotAlertSectors"),
    emailAlerts: document.getElementById("pilotEmailAlerts"),
    whatsappAlerts: document.getElementById("pilotWhatsAppAlerts"),
    alertStatus: document.getElementById("pilotAlertsStatus")
  };
  if (!selectors.mainUpdate || !selectors.dealGrid || !selectors.patentGrid) return;

  const updatesSection = selectors.mainUpdate.closest(".pilot-updates-section");
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  let data;
  let updateIndex = 0;
  let drawerReturnFocus = null;
  let alertsReturnFocus = null;
  let updateTimer = null;
  let isHovered = false;
  let hasFocus = false;
  let isDialogOpen = false;
  let preferences = loadPreferences();

  function loadPreferences() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return {
        sectors: Array.isArray(saved.sectors) ? saved.sectors.filter(value => typeof value === "string") : [],
        email: saved.email === true,
        whatsapp: saved.whatsapp === true
      };
    } catch (error) {
      console.warn("Unable to read saved homepage alert preferences.", error);
      return { sectors: [], email: false, whatsapp: false };
    }
  }

  function setStatus(message, isError = false) {
    if (!selectors.featureStatus) return;
    selectors.featureStatus.textContent = message;
    selectors.featureStatus.classList.toggle("is-error", isError);
  }

  function fillOptions(select, values) {
    for (const value of values) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      select.append(option);
    }
  }

  function dealForUpdate(update) {
    return data.pilotDeals.find(deal => deal.id === update.dealId);
  }

  function visibleUpdates() {
    const items = data.updates;
    if (!preferences.sectors.length) return items;
    return items.filter(update => {
      const deal = dealForUpdate(update);
      return deal && preferences.sectors.includes(deal.sector);
    });
  }

  function attachImageFallbacks(container) {
    container.querySelectorAll(".pilot-image-frame img").forEach(image => {
      image.addEventListener("error", () => {
        image.hidden = true;
        image.closest(".pilot-image-frame")?.classList.add("is-image-fallback");
      }, { once: true });
    });
  }

  function renderCarousel(direction = "next", animate = false) {
    const updates = visibleUpdates();
    if (!updates.length) {
      selectors.mainUpdate.innerHTML = '<p class="pilot-empty-state">No updates match your saved sector preferences.</p>';
      selectors.nextUpdates.innerHTML = "";
      selectors.updateDots.innerHTML = "";
      selectors.updatePosition.textContent = "0 / 0";
      return;
    }
    updateIndex = updateIndex % updates.length;
    const update = updates[updateIndex];
    const deal = dealForUpdate(update);
    selectors.updatePosition.textContent = `${updateIndex + 1} / ${updates.length}`;
    selectors.mainUpdate.innerHTML = `
      <article class="pilot-update-feature${animate ? " is-entering" : ""}" data-slide-direction="${direction}">
        <div class="pilot-image-frame pilot-update-image">
          <img src="${escapeHtml(update.img)}" alt="${escapeHtml(update.headline)}" fetchpriority="high"/>
          <div class="pilot-image-fallback" aria-hidden="true"><span>RMRDC PILOT PLANT</span><b>${escapeHtml(deal?.patent || "RMRDC")}</b></div>
        </div>
        <div class="pilot-update-copy">
          <div class="pilot-update-labels">
            <span class="pilot-update-badge" aria-label="Update status: ${escapeHtml(update.badge)}">${escapeHtml(update.badge)}</span>
            <span class="pilot-sector-tag pilot-update-sector">${escapeHtml(deal?.sector || "RMRDC")}</span>
          </div>
          <h3>${escapeHtml(update.headline)}</h3>
          <p>${escapeHtml(update.summary)}</p>
          <div class="pilot-update-actions">
            <button class="btn btn-primary" type="button" data-open-deal="${escapeHtml(update.dealId)}" data-recommender-title="${escapeHtml(deal?.title || update.headline)}">Explore Brief</button>
            <button class="btn btn-outline-light" type="button" data-open-alerts>Sign In for Alerts</button>
          </div>
        </div>
      </article>`;
    const previews = [1, 2].filter(offset => offset < updates.length).map(offset => {
      const index = (updateIndex + offset) % updates.length;
      const item = updates[index];
      const previewDeal = dealForUpdate(item);
      return `<button class="pilot-update-preview${animate ? " is-entering" : ""}" type="button" data-go-update="${index}" style="--preview-order:${offset - 1}">
        <span class="pilot-preview-index">${String(index + 1).padStart(2, "0")}</span>
        <span><b>${escapeHtml(previewDeal?.sector || "RMRDC")}</b><small class="pilot-preview-status">Update: ${escapeHtml(item.badge)}</small><strong>${escapeHtml(item.headline)}</strong></span>
        <span class="pilot-preview-arrow" aria-hidden="true">↗</span>
      </button>`;
    }).join("");
    selectors.nextUpdates.innerHTML = previews;
    selectors.updateDots.innerHTML = updates.map((item, index) =>
      `<button type="button" data-go-update="${index}" aria-label="Show update ${index + 1}: ${escapeHtml(item.headline)}" aria-current="${index === updateIndex ? "true" : "false"}"></button>`
    ).join("");
    attachImageFallbacks(selectors.mainUpdate);
  }

  function splitStates(state) {
    return state.split(/\s*&\s*/).filter(Boolean);
  }

  function matchesCapex(value, range) {
    if (range === "under-100") return value <= 100;
    if (range === "100-150") return value > 100 && value <= 150;
    if (range === "over-150") return value > 150;
    return true;
  }

  function filteredDeals() {
    const query = selectors.search.value.trim().toLowerCase();
    const sector = selectors.sectorFilter.value;
    const capex = selectors.capexFilter.value;
    const state = selectors.stateFilter.value;
    const structure = selectors.structureFilter.value;
    return data.pilotDeals.filter(deal => {
      const textMatch = !query || Object.values(deal).join(" ").toLowerCase().includes(query);
      const preferredMatch = !preferences.sectors.length || preferences.sectors.includes(deal.sector);
      return textMatch && preferredMatch && (!sector || deal.sector === sector) &&
        matchesCapex(deal.capexValue, capex) && (!state || splitStates(deal.state).includes(state)) &&
        (!structure || deal.dealStructure === structure);
    });
  }

  function renderDeals() {
    const deals = filteredDeals();
    selectors.dealCount.textContent = `${deals.length} of ${data.pilotDeals.length} pilot opportunities`;
    selectors.noDeals.hidden = deals.length > 0;
    selectors.dealGrid.innerHTML = deals.map(deal => `
      <article class="pilot-deal-card">
        <div class="pilot-image-frame pilot-deal-image">
          <img src="${escapeHtml(deal.img)}" alt="${escapeHtml(deal.title)} pilot plant" loading="lazy"/>
          <div class="pilot-image-fallback" aria-hidden="true"><span>RMRDC PILOT PLANT</span><b>${escapeHtml(deal.patent)}</b></div>
          <span class="pilot-patent-badge">${escapeHtml(deal.patent)}</span>
        </div>
        <div class="pilot-deal-body">
          <span class="pilot-sector-tag">${escapeHtml(deal.sector)}</span>
          <h3>${escapeHtml(deal.title)}</h3>
          <p class="pilot-deal-location">${escapeHtml(deal.state)} · ${escapeHtml(deal.dealStructure)}</p>
          <dl class="pilot-deal-metrics">
            <div><dt>CapEx</dt><dd>${escapeHtml(deal.capex)}</dd></div>
            <div><dt>Gross Margin</dt><dd>${escapeHtml(deal.margin)}</dd></div>
            <div><dt>Payback</dt><dd>${escapeHtml(deal.payback)}</dd></div>
          </dl>
          <button class="pilot-view-deal" type="button" data-open-deal="${escapeHtml(deal.id)}" data-recommender-title="${escapeHtml(deal.title)}">View Deal &amp; Data Room <span aria-hidden="true">→</span></button>
        </div>
      </article>`).join("");
    attachImageFallbacks(selectors.dealGrid);
  }

  function filteredPatents() {
    const query = selectors.patentSearch.value.trim().toLowerCase();
    const sector = selectors.patentSector.value;
    return data.patentCatalog.filter(patent => {
      const textMatch = !query || Object.values(patent).join(" ").toLowerCase().includes(query);
      return textMatch && (!sector || patent.sector === sector);
    });
  }

  function renderPatents() {
    const patents = filteredPatents();
    selectors.patentCount.textContent = `${patents.length} of ${data.patentCatalog.length} patents`;
    selectors.noPatents.hidden = patents.length > 0;
    selectors.patentGrid.innerHTML = patents.map(patent => `
      <article class="pilot-patent-card" data-recommender-title="${escapeHtml(patent.title)}">
        <div class="pilot-patent-card-top"><span>Patent No. ${escapeHtml(patent.sn)}</span><b>${escapeHtml(patent.patent)}</b></div>
        <h4>${escapeHtml(patent.title)}</h4>
        <span class="pilot-sector-tag">${escapeHtml(patent.sector)}</span>
        <p>${escapeHtml(patent.relevance)}</p>
      </article>`).join("");
  }

  function openDrawer(dealId) {
    const selectedDeal = data.pilotDeals.find(deal => deal.id === dealId);
    if (!selectedDeal) {
      console.error(`No pilot deal found for ${dealId}.`);
      setStatus("That pilot data room is unavailable.", true);
      return;
    }
    window.RMRDCAnalytics?.track("open_data_room");
    selectors.drawerTitle.textContent = selectedDeal.title;
    selectors.drawerDetails.innerHTML = `
      <span class="pilot-sector-tag">${escapeHtml(selectedDeal.sector)}</span>
      <p><strong>Patent:</strong> ${escapeHtml(selectedDeal.patent)}</p>
      <p><strong>Input → output:</strong> ${escapeHtml(selectedDeal.ioRatio)}</p>
      <p><strong>Buyer LOI status:</strong> ${escapeHtml(selectedDeal.loiStatus)}</p>
      <p><strong>CapEx:</strong> ${escapeHtml(selectedDeal.capex)} <span>·</span> <strong>Payback:</strong> ${escapeHtml(selectedDeal.payback)}</p>`;
    drawerReturnFocus = document.activeElement;
    selectors.drawerBackdrop.hidden = false;
    document.body.classList.add("pilot-dialog-open");
    syncDialogPause();
    selectors.drawer.focus();
  }

  function closeDrawer() {
    selectors.drawerBackdrop.hidden = true;
    if (selectors.alertsBackdrop.hidden) document.body.classList.remove("pilot-dialog-open");
    syncDialogPause();
    drawerReturnFocus?.focus?.();
  }

  function openAlerts() {
    alertsReturnFocus = document.activeElement;
    selectors.alertSectors.innerHTML = data.sectors.map(sector =>
      `<label><input type="checkbox" value="${escapeHtml(sector)}" ${preferences.sectors.includes(sector) ? "checked" : ""}/><span>${escapeHtml(sector)}</span></label>`
    ).join("");
    selectors.emailAlerts.checked = preferences.email;
    selectors.whatsappAlerts.checked = preferences.whatsapp;
    selectors.alertStatus.textContent = "";
    selectors.alertsBackdrop.hidden = false;
    document.body.classList.add("pilot-dialog-open");
    syncDialogPause();
    selectors.alertsModal.focus();
  }

  function closeAlerts() {
    selectors.alertsBackdrop.hidden = true;
    if (selectors.drawerBackdrop.hidden) document.body.classList.remove("pilot-dialog-open");
    syncDialogPause();
    alertsReturnFocus?.focus?.();
  }

  function autoplayPaused() {
    return isHovered || hasFocus || isDialogOpen || reducedMotionQuery.matches || document.hidden;
  }

  function clearUpdateTimer() {
    if (updateTimer !== null) {
      window.clearTimeout(updateTimer);
      updateTimer = null;
    }
  }

  function scheduleUpdate() {
    clearUpdateTimer();
    if (autoplayPaused() || visibleUpdates().length < 2) return;
    updateTimer = window.setTimeout(() => {
      updateTimer = null;
      if (autoplayPaused()) return;
      const count = visibleUpdates().length;
      if (count < 2) return;
      updateIndex = (updateIndex + 1) % count;
      renderCarousel("next", true);
      scheduleUpdate();
    }, updateIntervalMs);
  }

  function syncDialogPause() {
    isDialogOpen = !selectors.drawerBackdrop.hidden || !selectors.alertsBackdrop.hidden;
    scheduleUpdate();
  }

  function resetUpdateTimer() {
    scheduleUpdate();
  }

  function savePreferences() {
    const nextPreferences = {
      sectors: [...selectors.alertSectors.querySelectorAll('input[type="checkbox"]:checked')].map(input => input.value),
      email: selectors.emailAlerts.checked,
      whatsapp: selectors.whatsappAlerts.checked
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextPreferences));
    } catch (error) {
      console.error("Unable to save homepage alert preferences.", error);
      selectors.alertStatus.textContent = "Preferences could not be saved in this browser.";
      selectors.alertStatus.classList.add("is-error");
      return false;
    }
    preferences = nextPreferences;
    selectors.alertStatus.textContent = "Preferences saved for this browser.";
    selectors.alertStatus.classList.remove("is-error");
    updateIndex = 0;
    renderCarousel();
    renderDeals();
    resetUpdateTimer();
    return true;
  }

  function handleClick(event) {
    const target = event.target.closest("button, a");
    if (!target) return;
    if (target.matches("[data-update-prev]") || target.matches("[data-update-next]")) {
      const count = visibleUpdates().length;
      if (!count) return;
      updateIndex = (updateIndex + (target.matches("[data-update-next]") ? 1 : count - 1)) % count;
      renderCarousel(target.matches("[data-update-next]") ? "next" : "previous", true);
      resetUpdateTimer();
    } else if (target.hasAttribute("data-go-update")) {
      const nextIndex = Number(target.dataset.goUpdate);
      const count = visibleUpdates().length;
      const forwardDistance = (nextIndex - updateIndex + count) % count;
      updateIndex = nextIndex;
      renderCarousel(forwardDistance <= count / 2 ? "next" : "previous", true);
      resetUpdateTimer();
    } else if (target.hasAttribute("data-open-deal")) {
      openDrawer(target.dataset.openDeal);
    } else if (target.hasAttribute("data-open-alerts")) {
      openAlerts();
    } else if (target.hasAttribute("data-close-drawer")) {
      closeDrawer();
    } else if (target.hasAttribute("data-close-alerts")) {
      closeAlerts();
    } else if (target.id === "savePilotPreferences") {
      savePreferences();
    } else if (target.id === "clearPilotFilters") {
      selectors.search.value = "";
      selectors.sectorFilter.value = "";
      selectors.capexFilter.value = "";
      selectors.stateFilter.value = "";
      selectors.structureFilter.value = "";
      renderDeals();
    } else if (target.id === "togglePatentCatalog") {
      const willExpand = selectors.patentCatalog.hidden;
      selectors.patentCatalog.hidden = !willExpand;
      target.setAttribute("aria-expanded", String(willExpand));
      target.textContent = willExpand ? "Hide Patent Catalog" : "Explore More (40+ RMRDC Patents)";
      if (willExpand) renderPatents();
    } else if (target.id === "pilotAccountLink" && !savePreferences()) {
      event.preventDefault();
    }
  }

  function trapDialogFocus(event) {
    if (event.key === "Escape") {
      if (!selectors.alertsBackdrop.hidden) closeAlerts();
      else if (!selectors.drawerBackdrop.hidden) closeDrawer();
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = !selectors.alertsBackdrop.hidden ? selectors.alertsModal :
      !selectors.drawerBackdrop.hidden ? selectors.drawer : null;
    if (!dialog) return;
    const focusable = [...dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')]
      .filter(element => !element.hidden);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function initialize(dataResponse) {
    if (!Array.isArray(dataResponse.updates) || !Array.isArray(dataResponse.pilotDeals) ||
        !Array.isArray(dataResponse.patentCatalog) || dataResponse.updates.length !== 6 ||
        dataResponse.pilotDeals.length !== 6 || dataResponse.patentCatalog.length !== 40) {
      throw new Error("Pilot dataset did not contain the expected updates, deals, and patents.");
    }
    data = { ...dataResponse, sectors: [...new Set(dataResponse.pilotDeals.map(deal => deal.sector))] };
    preferences.sectors = preferences.sectors.filter(sector => data.sectors.includes(sector));
    fillOptions(selectors.sectorFilter, data.sectors);
    fillOptions(selectors.stateFilter, [...new Set(data.pilotDeals.flatMap(deal => splitStates(deal.state)))].sort());
    fillOptions(selectors.structureFilter, [...new Set(data.pilotDeals.map(deal => deal.dealStructure))].sort());
    fillOptions(selectors.patentSector, [...new Set(data.patentCatalog.map(patent => patent.sector))].sort());
    renderCarousel();
    renderDeals();
    updatesSection.addEventListener("mouseenter", () => {
      isHovered = true;
      scheduleUpdate();
    });
    updatesSection.addEventListener("mouseleave", () => {
      isHovered = false;
      scheduleUpdate();
    });
    updatesSection.addEventListener("focusin", () => {
      hasFocus = true;
      scheduleUpdate();
    });
    updatesSection.addEventListener("focusout", () => {
      window.setTimeout(() => {
        hasFocus = updatesSection.contains(document.activeElement);
        scheduleUpdate();
      }, 0);
    });
    const handleMotionPreferenceChange = () => scheduleUpdate();
    if (typeof reducedMotionQuery.addEventListener === "function") {
      reducedMotionQuery.addEventListener("change", handleMotionPreferenceChange);
    } else {
      reducedMotionQuery.addListener(handleMotionPreferenceChange);
    }
    document.addEventListener("visibilitychange", scheduleUpdate);
    document.addEventListener("click", handleClick);
    document.addEventListener("keydown", trapDialogFocus);
    [selectors.search, selectors.sectorFilter, selectors.capexFilter, selectors.stateFilter, selectors.structureFilter]
      .forEach(element => element.addEventListener("input", renderDeals));
    [selectors.patentSearch, selectors.patentSector].forEach(element => element.addEventListener("input", renderPatents));
    selectors.drawerBackdrop.addEventListener("click", event => {
      if (event.target === selectors.drawerBackdrop) closeDrawer();
    });
    selectors.alertsBackdrop.addEventListener("click", event => {
      if (event.target === selectors.alertsBackdrop) closeAlerts();
    });
    setStatus("");
    scheduleUpdate();
  }

  fetch("/api/rmrdc-pilot-data", { headers: { Accept: "application/json" } })
    .then(response => {
      if (!response.ok) throw new Error(`Pilot data request failed (${response.status}).`);
      return response.json();
    })
    .then(initialize)
    .catch(error => {
      console.error("Unable to initialize RMRDC pilot sections.", error);
      setStatus("Pilot opportunities are temporarily unavailable.", true);
    });
})();
