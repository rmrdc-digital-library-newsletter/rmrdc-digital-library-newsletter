(() => {
  const roleByPortal = {
    library: "user",
    library_user: "user",
    user: "user",
    researcher: "researcher",
    investor: "investor",
    fabricator: "fabricator"
  };
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);

  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = "css/hybrid-recommender.css";
  document.head.append(stylesheet);

  function portalRole() {
    return roleByPortal[document.body?.dataset.portal] || null;
  }

  async function logEvent(technologyId, eventType) {
    if (!window.db || !uuidPattern.test(String(technologyId || ""))) return;
    const allowedEvents = ["view", "open_data_room", "bookmark", "ask_librarian", "bid_interest"];
    if (!allowedEvents.includes(eventType)) return;

    const { data: { user } = {}, error: authError } = await window.db.auth.getUser();
    if (authError) {
      console.warn("Could not identify the signed-in user for recommender activity:", authError);
      return;
    }
    if (!user) return;

    const { error } = await window.db.from("user_events").insert({
      user_id: user.id,
      technology_id: technologyId,
      event_type: eventType
    });
    if (error) console.warn("Could not record recommender activity:", error);
  }

  async function logTitleEvent(title, eventType) {
    if (!window.db || !title) return;
    const { data: technologyId, error } = await window.db.rpc("get_recommender_technology_id", {
      p_title: title
    });
    if (error) {
      console.warn("Could not find the approved technology for this activity:", error);
      return;
    }
    if (technologyId) await logEvent(technologyId, eventType);
  }

  async function logMentionEvent(text, eventType) {
    if (!window.db || !text) return;
    const { data: technologyId, error } = await window.db.rpc("get_recommender_technology_mention", {
      p_text: text
    });
    if (error) {
      console.warn("Could not match the question to an approved technology:", error);
      return;
    }
    if (technologyId) await logEvent(technologyId, eventType);
  }

  window.RMRDCHybridRecommender = {
    logEvent,
    logTitleEvent,
    logMentionEvent
  };

  function selectedValues(form, name) {
    return Array.from(form.querySelectorAll(`input[name="${name}"]:checked`), input => input.value);
  }

  function profileValues(value) {
    if (Array.isArray(value)) return value.filter(item => typeof item === "string" && item.trim());
    return String(value || "").split(/[,;\n]/).map(item => item.trim()).filter(Boolean);
  }

  async function profilePreferences(userId, role) {
    const profiles = {
      investor: {
        table: "investor_profiles_v2",
        columns: "sectors,geographic_interests,engagement_models,investment_min,investment_max"
      },
      fabricator: {
        table: "fabricator_profiles_v2",
        columns: "industries_served,geographic_coverage"
      },
      researcher: { table: "researcher_profiles", columns: "research_areas" },
      user: { table: "library_user_profiles", columns: "subject_areas" }
    };
    const profile = profiles[role];
    const { data, error } = await window.db.from(profile.table)
      .select(profile.columns)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;

    const sectors = role === "investor"
      ? profileValues(data?.sectors)
      : role === "fabricator"
        ? profileValues(data?.industries_served)
        : role === "researcher"
          ? profileValues(data?.research_areas)
          : profileValues(data?.subject_areas);
    return {
      sectors,
      feedstock_states: profileValues(data?.geographic_interests || data?.geographic_coverage),
      deal_structures: profileValues(data?.engagement_models),
      capex_min: data?.investment_min ?? null,
      capex_max: data?.investment_max ?? null,
      alert_channels: []
    };
  }

  function renderChoices(form, key, label, options, selected) {
    const group = form.querySelector(`[data-choice-group="${key}"]`);
    const values = Array.from(new Set([...(options || []), ...(selected || [])])).filter(Boolean);
    if (!values.length) {
      group.innerHTML = `<fieldset><legend>${label}</legend><p class="hybrid-muted">No options are available yet.</p></fieldset>`;
      return;
    }
    group.innerHTML = `<fieldset><legend>${label}</legend><div class="hybrid-choice-grid">${values.map(value => `
      <label><input type="checkbox" name="${key}" value="${escapeHtml(value)}" ${selected.includes(value) ? "checked" : ""}>
        <span>${escapeHtml(value)}</span></label>`).join("")}</div></fieldset>`;
  }

  function renderRecommendations(container, recommendations, notifications) {
    const feed = container.querySelector("[data-hybrid-feed]");
    const notices = (notifications || []).map(item => {
      const technology = item.technology || {};
      const link = technology.id
        ? `<a href="technology-opportunity.html?id=${encodeURIComponent(technology.id)}" data-technology-id="${escapeHtml(technology.id)}" data-recommender-event="view">View technology</a>`
        : "";
      return `<article class="hybrid-notification${item.is_read ? "" : " is-unread"}">
        <div><strong>${escapeHtml(technology.title || "Technology update")}</strong>
        <p>${escapeHtml(item.match_reason)}</p><small>${escapeHtml(technology.sector || "")}</small></div>
        ${link}<button type="button" data-mark-read="${escapeHtml(item.id)}" ${item.is_read ? "hidden" : ""}>Mark read</button>
      </article>`;
    }).join("");
    const cards = (recommendations || []).map(item => `
      <article class="hybrid-technology-card">
        <div class="hybrid-card-meta"><span>${escapeHtml(item.sector || "RMRDC technology")}</span>
          <strong>${Math.round(Number(item.match_score) || 0)}% match</strong></div>
        <h4>${escapeHtml(item.title)}</h4>
        <p>${escapeHtml(item.match_reason || item.summary || "Approved RMRDC technology")}</p>
        <dl>
          ${item.patent_no ? `<div><dt>Patent</dt><dd>${escapeHtml(item.patent_no)}</dd></div>` : ""}
          ${item.state ? `<div><dt>Feedstock state</dt><dd>${escapeHtml(item.state)}</dd></div>` : ""}
          ${item.capex_value != null ? `<div><dt>CapEx</dt><dd>₦${Number(item.capex_value).toLocaleString()}</dd></div>` : ""}
          ${item.deal_structure ? `<div><dt>Deal structure</dt><dd>${escapeHtml(item.deal_structure)}</dd></div>` : ""}
        </dl>
        <a href="technology-opportunity.html?id=${encodeURIComponent(item.id)}" data-technology-id="${escapeHtml(item.id)}" data-recommender-event="view">View technology</a>
      </article>`).join("");

    feed.innerHTML = `${notices ? `<div class="hybrid-notifications"><h4>Your account alerts</h4>${notices}</div>` : ""}
      <div class="hybrid-technology-grid">${cards}</div>
      ${!cards ? '<p class="hybrid-muted">No approved technologies match these preferences yet.</p>' : ""}`;

    feed.querySelectorAll("[data-mark-read]").forEach(button => {
      button.addEventListener("click", async () => {
        button.disabled = true;
        const { error } = await window.db.from("notifications_feed")
          .update({ is_read: true })
          .eq("id", button.dataset.markRead);
        if (error) {
          button.disabled = false;
          console.error("Could not mark the recommendation as read:", error);
          container.querySelector("[data-hybrid-status]").textContent = "Could not update this notification. Please try again.";
          return;
        }
        button.closest(".hybrid-notification")?.classList.remove("is-unread");
        button.hidden = true;
      });
    });
  }

  async function setupRecommendations() {
    const role = portalRole();
    if (!role || !window.db) return;
    const anchor = document.querySelector(".portal-content .welcome-row, .portal-content .library-hero");
    if (!anchor) return;

    const container = document.createElement("section");
    container.className = "panel hybrid-recommendations";
    container.innerHTML = `
      <div class="panel-head">
        <div><h3>Recommended for You</h3><p>Approved RMRDC technologies matched to your interests and activity.</p></div>
        <button class="outline-btn" type="button" data-hybrid-refresh>Refresh</button>
      </div>
      <details class="hybrid-preferences">
        <summary>Recommendation preferences</summary>
        <form data-hybrid-preferences>
          <div data-choice-group="sectors"></div>
          <div data-choice-group="feedstock_states"></div>
          <div data-choice-group="deal_structures"></div>
          <fieldset><legend>CapEx range (₦)</legend><div class="hybrid-range">
            <label>Minimum<input name="capex_min" type="number" min="0" step="any"></label>
            <label>Maximum<input name="capex_max" type="number" min="0" step="any"></label>
          </div></fieldset>
          <fieldset><legend>Alert channels</legend><div class="hybrid-choice-grid">
            <label><input type="checkbox" name="alert_channels" value="email"><span>Email</span></label>
            <label><input type="checkbox" name="alert_channels" value="whatsapp"><span>WhatsApp</span></label>
          </div></fieldset>
          <fieldset><legend>WhatsApp phone number</legend><label class="hybrid-phone-label">Include country code
            <input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+2348000000000"></label></fieldset>
          <div class="hybrid-preference-actions"><button class="primary-btn" type="submit">Save preferences</button>
            <p data-hybrid-preference-status role="status" aria-live="polite"></p></div>
        </form>
      </details>
      <p class="hybrid-status" data-hybrid-status role="status" aria-live="polite">Loading recommendations…</p>
      <div data-hybrid-feed></div>`;
    anchor.after(container);

    const form = container.querySelector("[data-hybrid-preferences]");
    const preferenceStatus = container.querySelector("[data-hybrid-preference-status]");
    const status = container.querySelector("[data-hybrid-status]");
    let userId;
    let options = { sectors: [], feedstock_states: [], deal_structures: [] };
    let preferences;

    async function load() {
      status.textContent = "Loading recommendations…";
      const { data: { user } = {}, error: authError } = await window.db.auth.getUser();
      if (authError) throw authError;
      if (!user) {
        status.textContent = "Sign in to view recommendations.";
        return;
      }
      userId = user.id;

      const [optionsResult, preferencesResult] = await Promise.all([
        window.db.rpc("get_recommendation_options"),
        window.db.from("user_preferences")
          .select("sectors,feedstock_states,deal_structures,capex_min,capex_max,alert_channels")
          .eq("user_id", userId)
          .eq("portal_role", role)
          .maybeSingle()
      ]);
      if (optionsResult.error) throw optionsResult.error;
      if (preferencesResult.error) throw preferencesResult.error;
      options = optionsResult.data || options;
      preferences = preferencesResult.data;

      if (!preferences) {
        const defaults = await profilePreferences(userId, role);
        const { error } = await window.db.from("user_preferences").insert({
          user_id: userId,
          portal_role: role,
          ...defaults
        });
        if (error) throw error;
        preferences = defaults;
      }

      renderChoices(form, "sectors", "Sectors", options.sectors, preferences.sectors || []);
      renderChoices(form, "feedstock_states", "Feedstock states", options.feedstock_states, preferences.feedstock_states || []);
      renderChoices(form, "deal_structures", "Deal structures", options.deal_structures, preferences.deal_structures || []);
      form.elements.capex_min.value = preferences.capex_min ?? "";
      form.elements.capex_max.value = preferences.capex_max ?? "";
      form.querySelectorAll('input[name="alert_channels"]').forEach(input => {
        input.checked = (preferences.alert_channels || []).includes(input.value);
      });
      const [{ data: profilePhone }, { data: subscriberPhone }] = await Promise.all([
        window.db.from("profiles").select("phone").eq("id", userId).maybeSingle(),
        window.db.from("research_subscribers").select("phone").eq("profile_id", userId).maybeSingle()
      ]);
      form.elements.phone.value = subscriberPhone?.phone || profilePhone?.phone || "";

      const [recommendationResult, notificationResult] = await Promise.all([
        window.db.rpc("get_recommendations", {
          p_user_id: userId,
          p_portal_role: role,
          p_limit: 8
        }),
        window.db.from("notifications_feed")
          .select("id,technology_id,match_score,match_reason,is_read,created_at,technology:technologies(id,title,sector)")
          .eq("user_id", userId)
          .eq("portal_role", role)
          .order("created_at", { ascending: false })
          .limit(5)
      ]);
      if (recommendationResult.error) throw recommendationResult.error;
      if (notificationResult.error) throw notificationResult.error;
      renderRecommendations(container, recommendationResult.data || [], notificationResult.data || []);
      status.textContent = "";
    }

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const minValue = form.elements.capex_min.value;
      const maxValue = form.elements.capex_max.value;
      const capexMin = minValue === "" ? null : Number(minValue);
      const capexMax = maxValue === "" ? null : Number(maxValue);
      if (capexMin != null && capexMax != null && capexMin > capexMax) {
        preferenceStatus.textContent = "Minimum CapEx cannot exceed maximum CapEx.";
        return;
      }
      const alertChannels = selectedValues(form, "alert_channels");
      const phone = form.elements.phone.value.trim();
      if (alertChannels.includes("whatsapp") && !/^\+[1-9]\d{7,14}$/.test(phone)) {
        preferenceStatus.textContent = "Enter your WhatsApp number in international format, for example +2348000000000.";
        return;
      }

      const values = {
        sectors: selectedValues(form, "sectors"),
        feedstock_states: selectedValues(form, "feedstock_states"),
        deal_structures: selectedValues(form, "deal_structures"),
        capex_min: capexMin,
        capex_max: capexMax,
        alert_channels: alertChannels,
        updated_at: new Date().toISOString()
      };
      const { error } = await window.db.from("user_preferences")
        .update(values)
        .eq("user_id", userId)
        .eq("portal_role", role);
      if (error) {
        console.error("Could not save recommender preferences:", error);
        preferenceStatus.textContent = "Preferences could not be saved. Please try again.";
        return;
      }

      const { data: { user } = {}, error: userError } = await window.db.auth.getUser();
      if (!userError && user?.email) {
        const deliveryUpdate = await window.db.rpc("save_recommender_delivery_preferences", {
          p_phone: phone || null,
          p_email_enabled: alertChannels.includes("email"),
          p_whatsapp_enabled: alertChannels.includes("whatsapp")
        });
        if (deliveryUpdate.error) {
          console.warn("Could not sync alert delivery preferences:", deliveryUpdate.error);
          preferenceStatus.textContent = "Recommendation preferences saved, but delivery preferences could not be synced.";
        }
      }
      preferenceStatus.textContent = "Preferences saved.";
      try {
        await load();
        preferenceStatus.textContent = "Preferences saved.";
      } catch (loadError) {
        console.error("Could not refresh recommendations:", loadError);
        status.textContent = "Preferences were saved, but recommendations could not be refreshed.";
      }
    });

    container.querySelector("[data-hybrid-refresh]").addEventListener("click", async () => {
      try {
        await load();
      } catch (error) {
        console.error("Could not load hybrid recommendations:", error);
        status.textContent = "Recommendations could not be loaded. Please try again.";
      }
    });

    try {
      await load();
    } catch (error) {
      console.error("Could not initialize hybrid recommendations:", error);
      status.textContent = "Recommendations could not be loaded. Please try again.";
    }
  }

  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const dealRoomButton = target.closest("[data-open-deal]");
    if (dealRoomButton) {
      const title = dealRoomButton.dataset.recommenderTitle ||
        dealRoomButton.closest(".pilot-deal-card")?.querySelector("h3")?.textContent?.trim();
      if (title) void logTitleEvent(title, "open_data_room");
      return;
    }

    const eventTarget = target.closest("[data-technology-id][data-recommender-event]");
    if (eventTarget) {
      void logEvent(eventTarget.dataset.technologyId, eventTarget.dataset.recommenderEvent);
      return;
    }

    const opportunityLink = target.closest('a[href*="technology-opportunity.html"]');
    if (opportunityLink) {
      const url = new URL(opportunityLink.href, location.href);
      const technologyId = url.searchParams.get("id");
      if (technologyId && uuidPattern.test(technologyId)) {
        void logEvent(technologyId, "view");
      } else if (url.searchParams.has("title")) {
        void logTitleEvent(url.searchParams.get("title"), "view");
      }
      return;
    }

    const bidButton = target.closest('button[onclick*="openFabricationRequest"]');
    if (bidButton) {
      const title = bidButton.getAttribute("onclick")?.match(/openFabricationRequest\(['"](.+?)['"]\)/)?.[1];
      if (title) void logTitleEvent(title, "bid_interest");
      return;
    }

    const titleTarget = target.closest("[data-open-title], .pilot-patent-card, .nissramp-technology-card, .deal-card");
    if (titleTarget) {
      const title = titleTarget.dataset.openTitle ||
        titleTarget.dataset.recommenderTitle ||
        titleTarget.querySelector(".tech-title, h3, h4")?.textContent?.trim();
      if (title) void logTitleEvent(title, "view");
    }
  }, true);

  function start() {
    void setupRecommendations();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
