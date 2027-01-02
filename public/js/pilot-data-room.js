(() => {
  const status = document.querySelector("[data-room-status]");
  const title = document.querySelector("[data-room-title]");
  const summary = document.querySelector("[data-room-summary]");
  const notice = document.querySelector("[data-room-notice]");
  const select = document.getElementById("pilotRoomDeal");
  let stage = document.getElementById("pilotRoomStage");
  const chapters = document.getElementById("pilotRoomChapters");
  const position = document.querySelector("[data-room-position]");
  const previous = document.querySelector("[data-room-prev]");
  const next = document.querySelector("[data-room-next]");
  if (!status || !title || !summary || !notice || !select || !stage || !chapters || !position || !previous || !next) return;

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const missing = "Not provided in the current pilot record.";
  let deals = [];
  let pageFlip = null;
  let currentIndex = 0;
  let singlePageMode = false;
  const demoDeal = {
    id: "demo-natural-fibre-panels",
    title: "Natural Fibre Composite Panels",
    sector: "Construction Materials",
    state: "Illustrative Nigeria sourcing scenario",
    patent: "Illustrative IP profile",
    dealStructure: "Equity / JV · example only",
    capex: "₦85M · illustrative",
    margin: "26–31% · illustrative range",
    payback: "18 months · illustrative",
    ioRatio: "78% material conversion · illustrative",
    loiStatus: "Sample buyer validation stage · not a real commitment",
    isDemo: true
  };
  const tradeProducts = [
    ["250700", "Kaolin and other kaolinic clays"],
    ["252620", "Talc, crushed or powdered"],
    ["283911", "Sodium metasilicates"],
    ["283325", "Copper sulphates"],
    ["382311", "Stearic acid"],
    ["110814", "Cassava starch"],
    ["391390", "Other natural polymers, primary forms"],
    ["250100", "Salt and pure sodium chloride"],
    ["252020", "Gypsum and anhydrite"],
    ["251110", "Natural barium sulphate (barytes)"],
    ["260111", "Iron ores and concentrates"],
    ["260700", "Lead ores and concentrates"],
    ["271490", "Natural bitumen and asphalt"],
    ["270112", "Bituminous coal"],
    ["252220", "Slaked lime"]
  ];
  const tradeCodesByDeal = {
    "kaolin-01": "250700",
    "shea-03": "382311",
    "talc-04": "252620",
    "rice-husk-06": "283911",
    "patent-catalog-15": "283325",
    "patent-catalog-34": "252220",
    "patent-catalog-43": "283911"
  };
  const ngsaStateMaps = [
    ["FCT Abuja", "https://ngsa.gov.ng/wp-content/uploads/2024/08/FCT-Abuja-Mineral-Resources-Map-2022.pdf"],
    ["Adamawa", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Adamawa-Mineral-Resources-Map-2021.pdf"],
    ["Cross River", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Cross-River-State-Mineral-Resources-Map-2022.pdf"],
    ["Ebonyi", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Ebonyi-State-Mineral-Resources-Map-2021.pdf"],
    ["Edo", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Edo-State-Mineral-Resources-Map-2022.pdf"],
    ["Ekiti", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Ekiti-State-Mineral-Resources-Map-2022.pdf"],
    ["Enugu", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Enugu-State-Mineral-Resources-Map-2023.pdf"],
    ["Kebbi", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Kebbi-State-Mineral-Resources-Map-2022.pdf"],
    ["Kogi", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Kogi-State-Mineral-Resources-Map-2022.pdf"],
    ["Kwara", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Kwara-State-Mineral-Resources-Map-2022.pdf"],
    ["Lagos", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Lagos-State-Mineral-Resources-Map-203.pdf"],
    ["Nasarawa", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Nasarawa-State-Mineral-Resources-Map-2022.pdf"],
    ["Ogun", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Ogun-State-Mineral-Resources-Map-2022.pdf"],
    ["Osun", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Osun-State-Mineral-Resources-Map-2023.pdf"],
    ["Oyo", "https://ngsa.gov.ng/wp-content/uploads/2024/08/Oyo-State-Mineral-Resources-Map-2022.pdf"]
  ];

  const chaptersFor = deal => {
    const media = window.RMRDCPilotMedia?.forDeal(deal);
    return [
    ...(deal.isDemo ? demoChaptersFor(deal) : []),
    ...(!deal.isDemo && deal.isPatentRecord ? patentChaptersFor(deal) : []),
    ...(!deal.isDemo && !deal.isPatentRecord ? [
    {
      title: "01 · Opportunity",
      markup: `<small>01 · Opportunity profile</small><h2>${escapeHtml(deal.title)}</h2>
        <p>This preview uses the existing RMRDC pilot record only. Values shown are record-listed, not independently validated.</p>
        <figure class="pilot-room-cover-image"><img data-pilot-image src="${escapeHtml(media?.src || deal.img || "")}" alt="${escapeHtml(media?.alt || `Project image for ${deal.title}`)}"></figure>
        <div class="pilot-room-fact-grid">${fact("Sector", deal.sector)}${fact("Location", deal.state)}${fact("Patent reference", deal.patent)}${fact("Deal structure", deal.dealStructure)}</div>`
    },
    {
      title: "02 · Technical & Operations",
      markup: `<small>02 · Technical & operational</small><h2>Process and pilot evidence</h2>
        <div class="pilot-room-fact-grid">${fact("Input to output", deal.ioRatio)}${fact("Pilot / validation status", deal.loiStatus)}${fact("TRL", missing)}${fact("Product specification", missing)}${fact("Plant capacity", missing)}${fact("Utilities and operating envelope", missing)}</div>
        <p class="pilot-room-missing">Laboratory results, process flow diagrams, operating conditions, and independent performance evidence have not been supplied in the current record.</p>`
    },
    {
      title: "03 · Financial & Commercial",
      markup: `<small>03 · Financial & commercial</small><h2>Investment snapshot</h2>
        <div class="pilot-room-fact-grid">${fact("Estimated CapEx (record-listed)", deal.capex)}${fact("Margin (record-listed)", deal.margin)}${fact("Payback (record-listed)", deal.payback)}${fact("Use of funds", missing)}${fact("Cash-flow model", missing)}${fact("Cost and pricing assumptions", missing)}</div>
        <p class="pilot-room-missing">The listed estimates are not accompanied by a model, assumptions, or supporting documents in the current record. No illustrative values have been substituted.</p>`
    },
    {
      title: "04 · Raw Material & Supply",
      markup: `<small>04 · Raw material & supply chain</small><h2>Feedstock and sourcing</h2>
        <div class="pilot-room-fact-grid">${fact("Record-listed location", deal.state)}${fact("Process ratio", deal.ioRatio)}${fact("Verified source volumes", missing)}${fact("Supplier register", missing)}${fact("Price and seasonality", missing)}${fact("Logistics assessment", missing)}</div>
        <p class="pilot-room-missing">A location or process ratio is not evidence of reserve size, supplier capacity, pricing, or logistics readiness.</p>`
    },
    {
      title: "05 · Trade & Raw Materials",
      markup: `<small>05 · Nigerian raw-material intelligence</small><h2>Trade flows and source maps</h2>
        ${tradeReferenceMarkup(deal)}`
    },
    {
      title: "06 · Pilot Evidence & Media",
      markup: `<small>06 · Pilot evidence & media</small><h2>Restricted operating evidence</h2>
        <p>These are requested diligence items, not confirmation that files exist or have been supplied.</p>
        ${[
          "Pilot-plant walkthrough video and operating footage",
          "Independent laboratory reports and pilot-run logs",
          "Product specifications and quality-control records",
          "Process flow, equipment list and plant layout"
        ].map(label => `<div class="pilot-room-document-status"><span>${label}</span><strong>Not linked</strong></div>`).join("")}
        <p class="pilot-room-missing">No project video or supporting evidence is linked to this public record.</p>`
    },
    {
      title: "07 · IP & Legal",
      markup: `<small>07 · IP & legal</small><h2>Rights and transaction terms</h2>
        <div class="pilot-room-fact-grid">${fact("Patent reference (record-listed)", deal.patent)}${fact("Deal structure (record-listed)", deal.dealStructure)}${fact("Ownership / inventors", missing)}${fact("Grant and maintenance status", missing)}${fact("Freedom-to-operate review", missing)}${fact("Executed agreements", missing)}</div>
        <p class="pilot-room-missing">Patent references are displayed as recorded and do not establish current ownership, enforceability, or freedom to operate.</p>`
    },
    {
      title: "08 · Regulatory",
      markup: `<small>08 · Regulatory & standards</small><h2>Compliance readiness</h2>
        <div class="pilot-room-fact-grid">${fact("Applicable standards", missing)}${fact("Certification status", missing)}${fact("Environmental approvals", missing)}${fact("Product testing", missing)}${fact("Regulatory correspondence", missing)}${fact("Export requirements", missing)}</div>
        <p class="pilot-room-missing">No regulatory or certification evidence is present in the current pilot record.</p>`
    },
    {
      title: "09 · Team & Engagement",
      markup: `<small>09 · Team & engagement</small><h2>Research and commercial engagement</h2>
        <div class="pilot-room-fact-grid">${fact("Buyer / validation note (record-listed)", deal.loiStatus)}${fact("Principal investigator", missing)}${fact("Technical team", missing)}${fact("Research facility", missing)}${fact("Engagement history", missing)}${fact("Offtake documentation", missing)}</div>
        <p class="pilot-room-missing">A record-listed buyer or validation note is not a substitute for signed letters, named contacts, or independently confirmed commitments.</p>`
    },
    {
      title: "10 · NDA & Evidence Vault",
      markup: `<small>10 · NDA & investor access</small><h2>Restricted investor evidence</h2>
        <p>These are the confidential diligence materials investors typically need to assess the opportunity. No files are linked to this pilot record.</p>
        ${investorEvidenceList(deal)}
        ${investorAccessPanel()}`
    }
    ] : [])
  ];
  };

  function patentChaptersFor(deal) {
    const media = window.RMRDCPilotMedia?.forDeal(deal);
    return [
      {
        title: "01 · Opportunity",
        markup: `<small>01 · Technology opportunity</small><h2>${escapeHtml(deal.title)}</h2>
          <p>Source: RMRDC patent catalogue. This record summarizes the catalogue entry; it is not a validated investment memorandum.</p>
          ${media?.isReference ? `<figure class="pilot-room-cover-image"><img data-pilot-image src="${escapeHtml(media.src)}" alt="${escapeHtml(media.alt)}"></figure>` : ""}
          <div class="pilot-room-fact-grid">${fact("Sector (catalogue)", deal.sector)}${fact("Patent reference (catalogue)", deal.patent)}${fact("Technology summary", deal.relevance)}${fact("Project location", missing)}</div>`
      },
      {
        title: "02 · Technical & Operations",
        markup: `<small>02 · Technical & operational</small><h2>Technology and readiness</h2>
          <div class="pilot-room-fact-grid">${fact("Process description", missing)}${fact("Input to output", missing)}${fact("TRL / validation", missing)}${fact("Capacity and operating envelope", missing)}${fact("Product specifications", missing)}${fact("Pilot video / operating evidence", missing)}</div>
          <p class="pilot-room-missing">The patent catalogue entry does not include plant-level operating data or independent test evidence.</p>`
      },
      {
        title: "03 · Financial & Commercial",
        markup: `<small>03 · Financial & commercial</small><h2>Investment case evidence</h2>
          <div class="pilot-room-fact-grid">${fact("CapEx / funding requirement", missing)}${fact("Margin / unit economics", missing)}${fact("Cash-flow model", missing)}${fact("Market size and pricing", missing)}${fact("Buyer validation", missing)}${fact("Commercial terms", missing)}</div>
          <p class="pilot-room-missing">No financial or market figures are inferred from the patent description.</p>`
      },
      {
        title: "04 · Raw Material & Supply",
        markup: `<small>04 · Raw material & supply</small><h2>Feedstock and supply diligence</h2>
          <div class="pilot-room-fact-grid">${fact("Required feedstock", missing)}${fact("Recorded project location", missing)}${fact("Supplier register", missing)}${fact("Verified volumes / reserves", missing)}${fact("Seasonality and pricing", missing)}${fact("Logistics", missing)}</div>
          <p class="pilot-room-missing">Confirm project-specific material needs and supplier evidence with RMRDC; national sample coverage is not a plant supply assessment.</p>`
      },
      {
        title: "05 · Trade & Raw Materials",
        markup: `<small>05 · Nigerian raw-material intelligence</small><h2>Trade flows and source maps</h2>${tradeReferenceMarkup(deal)}`
      },
      {
        title: "06 · Pilot Evidence & Media",
        markup: `<small>06 · Pilot evidence & media</small><h2>Restricted operating evidence</h2>
          <p>Requested diligence items; their listing does not confirm they exist or have been supplied.</p>
          ${[
            "Pilot-plant walkthrough video and operating footage",
            "Independent laboratory reports and pilot-run logs",
            "Product specifications and quality-control records",
            "Process flow, equipment list and plant layout"
          ].map(label => `<div class="pilot-room-document-status"><span>${label}</span><strong>Not linked</strong></div>`).join("")}
          <p class="pilot-room-missing">No project video or supporting evidence is linked to this patent-catalogue record.</p>`
      },
      {
        title: "07 · IP & Legal",
        markup: `<small>07 · IP & legal</small><h2>Patent and transaction diligence</h2>
          <div class="pilot-room-fact-grid">${fact("Patent reference (catalogue)", deal.patent)}${fact("Catalogue relevance statement", deal.relevance)}${fact("Application / grant documents", missing)}${fact("Current ownership / inventors", missing)}${fact("Maintenance and encumbrances", missing)}${fact("Freedom-to-operate review", missing)}${fact("Licence / transaction terms", missing)}</div>
          <p class="pilot-room-missing">A catalogue reference is not proof of grant, current ownership, enforceability or freedom to operate.</p>`
      },
      {
        title: "08 · Regulatory",
        markup: `<small>08 · Regulatory & standards</small><h2>Compliance readiness</h2>
          <div class="pilot-room-fact-grid">${fact("Applicable standards", missing)}${fact("Product testing", missing)}${fact("Certification status", missing)}${fact("Environmental / safety review", missing)}${fact("Regulatory correspondence", missing)}${fact("Export requirements", missing)}</div>
          <p class="pilot-room-missing">No regulatory approval or certification evidence is included in this catalogue entry.</p>`
      },
      {
        title: "09 · Team & Engagement",
        markup: `<small>09 · Team & engagement</small><h2>Research and commercial engagement</h2>
          <div class="pilot-room-fact-grid">${fact("Inventor / research lead", missing)}${fact("Technical team", missing)}${fact("Research facility", missing)}${fact("Commercial partners", missing)}${fact("Buyer commitments", missing)}${fact("Engagement history", missing)}</div>
          <p class="pilot-room-missing">The catalogue describes technology relevance, not the current project team or investor engagement status.</p>`
      },
      {
        title: "10 · NDA & Evidence Vault",
        markup: `<small>10 · NDA & investor access</small><h2>Restricted investor evidence</h2>
          <p>Confidential supporting documents are not linked to this public catalogue record.</p>
          ${investorEvidenceList(deal)}
          ${investorAccessPanel()}`
      }
    ];
  }

  function demoChaptersFor(deal) {
    return [
      {
        title: "01 · Business Model",
        markup: `<small>01 · Business model · illustrative demo</small>
          <div class="pilot-room-demo-heading"><div><span class="pilot-room-demo-badge">DEMO · NOT VERIFIED PROJECT DATA</span>
          <h2>${escapeHtml(deal.title)}</h2><p>${escapeHtml(deal.sector)} · RMRDC Research Centre · local raw-material technology (illustrative)</p></div>
          <div class="pilot-room-demo-metrics"><span>TRL <strong>6 · sample</strong></span><span>Market signal <strong>High · sample</strong></span><span>Raw material <strong>Available · sample</strong></span><span>IP status <strong>Patent pending · sample</strong></span></div></div>
          <div class="pilot-room-business-grid">
            ${fact("Problem", "Imported construction panels increase cost and leave local fibres underused. (Illustrative problem statement.)")}
            ${fact("Solution", "Composite panels made with locally sourced natural fibre and a recycled-polymer binder. (Concept demo.)")}
            ${fact("Target customers", "Building-material distributors, furniture makers and public-infrastructure contractors. (Sample segments.)")}
            ${fact("Value proposition", "A locally manufactured, specification-led alternative with traceable feedstock. (Illustrative proposition.)")}
            ${fact("Revenue model", "Panel sales, custom fabrication and licensing of a production process. (Example model.)")}
            ${fact("Partners & channels", "Research centre, fibre aggregators, fabricators and construction distributors. (Proposed only.)")}
          </div>`
      },
      {
        title: "02 · Import Substitution",
        markup: `<small>02 · Business model · import substitution</small><h2>Local value creation pathway</h2>
          <p>Illustrative index only: the chart demonstrates how import displacement could be presented after real market research. It is not trade data or a forecast.</p>
          <div class="pilot-room-chart-card"><strong>Example import substitution trajectory</strong>${importChart()}</div>
          <div class="pilot-room-flow"><span>Local fibre</span><b>→</b><span>Panel production</span><b>→</b><span>Domestic buyers</span><b>→</b><span>Potential import displacement</span></div>
          <p class="pilot-room-missing">Market size, import volumes, customer interviews, pricing benchmarks and buyer commitments must be validated before investment decisions.</p>`
      },
      {
        title: "03 · Technical",
        markup: `<small>03 · Technical & operational</small><h2>Concept process and product</h2>
          <p>Illustrative process schematic — not an approved engineering design.</p>
          <div class="pilot-room-process">${["Fibre preparation", "Binder mixing", "Press / cure", "Finish & test"].map((item, index) => `<div><span>0${index + 1}</span><strong>${item}</strong></div>`).join("")}</div>
          <div class="pilot-room-fact-grid">${fact("Sample product", "Natural-fibre composite construction panel")}${fact("Illustrative TRL", "6 · pilot-tested scenario")}${fact("Example conversion", "78% material conversion · assumption")}${fact("Panel strength / fire / moisture specs", "Not established in this demo")}</div>
          <p class="pilot-room-missing">Product performance, repeatability, safety and standards require laboratory and pilot evidence.</p>`
      },
      {
        title: "04 · Pilot Evidence",
        markup: `<small>04 · Technical evidence</small><h2>Performance evidence framework</h2>
          <p>Example dashboard layout. No underlying test results are being represented as real.</p>
          <div class="pilot-room-chart-card"><strong>Illustrative material conversion by batch</strong>${batchChart()}</div>
          <div class="pilot-room-fact-grid">${fact("Lab assays", "Demo placeholder · not supplied")}${fact("Pilot run log", "Demo placeholder · not supplied")}${fact("Quality certification", "Demo placeholder · not supplied")}${fact("Off-taker test", "Demo placeholder · not supplied")}</div>`
      },
      {
        title: "05 · Financial Model",
        markup: `<small>05 · Financial & commercial</small><h2>Unit economics and cash-flow view</h2>
          <p>Scenario illustration only. Values below are not an approved financial model or a claim about an RMRDC project.</p>
          <div class="pilot-room-chart-grid"><div class="pilot-room-chart-card"><strong>Example unit economics (₦ / panel)</strong>${economicsChart()}</div><div class="pilot-room-chart-card"><strong>Example three-year cash flow (₦m)</strong>${cashflowChart()}</div></div>
          <div class="pilot-room-fact-grid">${fact("Example pilot CapEx", "₦85M · assumption")}${fact("Example target price", "₦31,000 / panel · assumption")}${fact("Example payback", "18 months · scenario")}${fact("Example margin range", "26–31% · scenario assumption")}</div>
          <p class="pilot-room-missing">Validate quotations, capacity utilization, energy, labour, tax, working capital and sensitivity cases before using these figures.</p>`
      },
      {
        title: "06 · Raw Materials Map",
        markup: `<small>06 · Raw material & supply</small><h2>Official Nigerian resource maps</h2>
          <p>Use NGSA geological and state mineral-resource maps for resource-location context. Trade flows are shown separately and do not establish a deposit, supplier, reserve or project feedstock.</p>
          ${ngsaMapMarkup()}
          <h3>Trade data for selected raw materials</h3>${tradePanelMarkup(deal)}`
      },
      {
        title: "07 · Supply Chain",
        markup: `<small>07 · Raw material & supply chain</small><h2>From feedstock to customer</h2>
          <div class="pilot-room-supply-chain">${["Growers & collectors", "Aggregation / grading", "Panel factory", "Testing & certification", "Distributors / projects"].map((item, index) => `<div><span>${String(index + 1).padStart(2, "0")}</span><strong>${item}</strong><small>Proposed demo stage</small></div>`).join("")}</div>
          <div class="pilot-room-fact-grid">${fact("Seasonality & volume", "To be validated")}${fact("Supplier verification", "Demo placeholder")}${fact("Transport & storage cost", "Not modelled")}${fact("Buyer letters / LOIs", "No real commitment represented")}</div>
          <p class="pilot-room-missing">Use supplier due diligence, route costs, material specifications and documented buyer demand to replace this conceptual chain.</p>`
      },
      {
        title: "08 · IP & Legal",
        markup: `<small>08 · IP & legal</small><h2>Rights and transaction diligence</h2>
          <div class="pilot-room-fact-grid">${fact("Sample IP status", "Patent pending · illustrative only")}${fact("Sample reference", "RMRDC-IP-2024-009 · demo placeholder")}${fact("Ownership / inventors", "Not supplied")}${fact("Grant & maintenance status", "Not verified")}${fact("Freedom to operate", "Review required")}${fact("Example deal routes", "JV · process licence · fabrication partnership")}</div>
          <div class="pilot-room-missing">The sample patent wording and identifier are not a legal status claim. Confirm ownership, prosecution history, encumbrances and freedom to operate with counsel.</div>`
      },
      {
        title: "09 · Regulatory",
        markup: `<small>09 · Regulatory & standards</small><h2>Compliance readiness dashboard</h2>
          <div class="pilot-room-readiness">${[["Applicable Nigerian standard", "Identify"], ["Product testing", "Plan"], ["SON certification", "Pathway to confirm"], ["Environmental review", "Screen"], ["Export requirements", "Assess"]].map(([label, state]) => `<div><span>${label}</span><strong>${state}</strong></div>`).join("")}</div>
          <p class="pilot-room-missing">These are diligence workstreams, not approvals or certification claims. No regulatory submission or test result is represented as completed.</p>
          <div class="pilot-room-fact-grid">${fact("Responsible authority", "Confirm against final product and process")}${fact("Required evidence", "Test reports, safety documentation, environmental review")}</div>`
      },
      {
        title: "10 · NDA & Investor Access",
        markup: `<small>10 · NDA & investor access</small><h2>Team, transaction and full diligence</h2>
          <div class="pilot-room-fact-grid">${fact("Research lead", "Demo placeholder · identity not supplied")}${fact("Technical team", "Materials science · process engineering · quality (sample roles)")}${fact("Commercial support", "Fabricator · distributor · project finance (proposed)")}${fact("Engagement models", "JV · patent/process licence · R&D consultancy")}</div>
          <div class="pilot-room-transaction-steps"><span>01 · Validate evidence</span><span>02 · Confirm IP & compliance</span><span>03 · Test buyer demand</span><span>04 · Build an approved investment case</span></div>
          <p class="pilot-room-missing">All names, metrics, locations, estimates and status labels in this Natural Fibre Composite Panels profile are demo content. Replace with approved RMRDC evidence before external investor use.</p>
          ${investorEvidenceList(deal)}
          ${investorAccessPanel()}`
      }
    ];
  }

  function importChart() {
    return `<svg class="pilot-room-chart" viewBox="0 0 640 250" role="img" aria-label="Illustrative index chart comparing import share and local supply from 2026 to 2030">
      <g stroke="#dce4dc" stroke-width="1"><path d="M60 35H610M60 80H610M60 125H610M60 170H610M60 215H610"/></g>
      <g fill="#65766a" font-size="12"><text x="20" y="219">0</text><text x="14" y="174">25</text><text x="14" y="129">50</text><text x="14" y="84">75</text><text x="8" y="39">100</text></g>
      <g fill="#b9cbbf"><rect x="95" y="35" width="35" height="180"/><rect x="200" y="53" width="35" height="162"/><rect x="305" y="82" width="35" height="133"/><rect x="410" y="111" width="35" height="104"/><rect x="515" y="143" width="35" height="72"/></g>
      <g fill="#1c6843"><rect x="135" y="179" width="35" height="36"/><rect x="240" y="161" width="35" height="54"/><rect x="345" y="143" width="35" height="72"/><rect x="450" y="125" width="35" height="90"/><rect x="555" y="107" width="35" height="108"/></g>
      <g fill="#516456" font-size="12"><text x="103" y="237">2026</text><text x="208" y="237">2027</text><text x="313" y="237">2028</text><text x="418" y="237">2029</text><text x="523" y="237">2030</text></g>
      <g font-size="12"><rect x="365" y="8" width="12" height="12" fill="#b9cbbf"/><text x="382" y="19" fill="#516456">Import share index</text><rect x="505" y="8" width="12" height="12" fill="#1c6843"/><text x="522" y="19" fill="#516456">Local supply index</text></g>
    </svg>`;
  }

  function batchChart() {
    return `<svg class="pilot-room-chart" viewBox="0 0 520 210" role="img" aria-label="Illustrative conversion-rate values across four demo batches">
      <g stroke="#e0e6df"><path d="M52 35H500M52 75H500M52 115H500M52 155H500"/></g>
      <g fill="#68796c" font-size="11"><text x="12" y="159">60%</text><text x="12" y="119">70%</text><text x="12" y="79">80%</text><text x="12" y="39">90%</text></g>
      <polyline points="105,104 205,88 305,70 405,62" fill="none" stroke="#1b6843" stroke-width="4"/>
      <g fill="#b89a50"><circle cx="105" cy="104" r="6"/><circle cx="205" cy="88" r="6"/><circle cx="305" cy="70" r="6"/><circle cx="405" cy="62" r="6"/></g>
      <g fill="#53665a" font-size="12"><text x="85" y="184">Batch A</text><text x="185" y="184">Batch B</text><text x="285" y="184">Batch C</text><text x="385" y="184">Batch D</text></g>
      <text x="428" y="60" fill="#1b6843" font-size="12" font-weight="700">demo</text></svg>`;
  }

  function economicsChart() {
    return `<svg class="pilot-room-chart" viewBox="0 0 460 235" role="img" aria-label="Illustrative costs and selling price per panel">
      <g fill="#647568" font-size="11"><text x="6" y="42">Target price</text><text x="6" y="92">Feedstock</text><text x="6" y="142">Processing</text><text x="6" y="192">Overhead &amp; QC</text></g>
      <g><rect x="115" y="23" width="270" height="28" rx="4" fill="#1b6843"/><rect x="115" y="73" width="63" height="28" rx="4" fill="#b89a50"/><rect x="115" y="123" width="60" height="28" rx="4" fill="#769882"/><rect x="115" y="173" width="40" height="28" rx="4" fill="#b9cbbf"/></g>
      <g fill="#304e3b" font-size="12" font-weight="700"><text x="394" y="42">₦31,000</text><text x="187" y="92">₦7,200</text><text x="184" y="142">₦6,800</text><text x="164" y="192">₦4,500</text></g>
      <text x="115" y="225" fill="#68796c" font-size="10">Example production cost ₦18,500 · assumptions only</text></svg>`;
  }

  function cashflowChart() {
    return `<svg class="pilot-room-chart" viewBox="0 0 460 235" role="img" aria-label="Illustrative three-year cash-flow curve">
      <g stroke="#e0e6df"><path d="M48 35H440M48 80H440M48 125H440M48 170H440"/></g>
      <g fill="#647568" font-size="11"><text x="10" y="174">0</text><text x="5" y="129">10</text><text x="5" y="84">20</text><text x="5" y="39">30</text></g>
      <polyline points="100,153 220,112 340,62" fill="none" stroke="#1b6843" stroke-width="4"/>
      <g fill="#b89a50"><circle cx="100" cy="153" r="6"/><circle cx="220" cy="112" r="6"/><circle cx="340" cy="62" r="6"/></g>
      <g fill="#53665a" font-size="12"><text x="79" y="194">Year 1</text><text x="199" y="194">Year 2</text><text x="319" y="194">Year 3</text></g>
      <text x="100" y="144" fill="#1b6843" font-size="11">4</text><text x="220" y="103" fill="#1b6843" font-size="11">13</text><text x="340" y="53" fill="#1b6843" font-size="11">24</text>
      <text x="102" y="225" fill="#68796c" font-size="10">₦m · illustrative scenario</text></svg>`;
  }

  function ngsaMapMarkup() {
    const links = ngsaStateMaps.map(([state, url]) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer">${escapeHtml(state)}</a>`
    ).join("");
    return `<section class="pilot-room-ngsa-map" aria-label="NGSA state mineral resource maps">
      <p>Official state geological and mineral-resource maps from the Nigerian Geological Survey Agency.</p>
      <a href="https://ngsa.gov.ng/geological-maps/" target="_blank" rel="noopener noreferrer">Browse NGSA geological maps and reports</a>
      <details class="pilot-room-ngsa-map-list"><summary>Available state mineral-resource maps</summary><div>${links}</div></details>
      <p class="pilot-room-missing">These maps provide regional geological context; they do not verify a specific supplier, reserve volume or pilot-plant feedstock.</p>
    </section>`;
  }

  function tradePanelMarkup(deal) {
    const defaultCode = tradeCodesByDeal[deal.id] || "";
    const year = new Date().getUTCFullYear() - 2;
    const productOptions = tradeProducts.map(([code, name]) =>
      `<option value="${code}" ${code === defaultCode ? "selected" : ""}>${escapeHtml(name)} · HS ${code}</option>`
    ).join("");
    const years = Array.from({ length: 7 }, (_, index) => year - index)
      .map(value => `<option value="${value}" ${value === year ? "selected" : ""}>${value}</option>`)
      .join("");
    return `<section class="pilot-room-trade-panel" data-trade-panel>
      <p>UN Comtrade reports international trade by product code and period. It does not report deposit locations or domestic supplier capacity.</p>
      <div class="pilot-room-trade-controls">
        <label>Product / HS code<select data-trade-code><option value="">Choose a commodity</option>${productOptions}</select></label>
        <label>Reporting year<select data-trade-year>${years}</select></label>
        <button type="button" data-trade-load>Load trade data</button>
      </div>
      <p data-trade-status role="status">Choose a commodity to load Nigeria’s import and export figures.</p>
      <div data-trade-results class="pilot-room-trade-results" aria-live="polite"></div>
      <p class="pilot-room-trade-source">Trade source: <a href="https://comtradeapi.un.org/" target="_blank" rel="noopener noreferrer">UN Comtrade</a>. For an official Nigerian cross-check, see <a href="https://nigerianstat.gov.ng/elibrary" target="_blank" rel="noopener noreferrer">NBS Foreign Trade reports</a>. NBS publications are periodic and are not automatically fetched as an API here.</p>
    </section>`;
  }

  function tradeReferenceMarkup(deal) {
    return `${tradePanelMarkup(deal)}${ngsaMapMarkup()}`;
  }

  function bindTradePanels(container) {
    container.querySelectorAll("[data-trade-panel]").forEach(panel => {
      const code = panel.querySelector("[data-trade-code]");
      const year = panel.querySelector("[data-trade-year]");
      const button = panel.querySelector("[data-trade-load]");
      if (!code || !year || !button) return;
      button.addEventListener("click", () => loadTradeData(panel));
      if (code.value) loadTradeData(panel);
    });
  }

  async function loadTradeData(panel) {
    const code = panel.querySelector("[data-trade-code]");
    const year = panel.querySelector("[data-trade-year]");
    const button = panel.querySelector("[data-trade-load]");
    const status = panel.querySelector("[data-trade-status]");
    const results = panel.querySelector("[data-trade-results]");
    if (!code || !year || !button || !status || !results) return;
    if (!code.value) {
      status.textContent = "Choose a commodity first.";
      results.replaceChildren();
      return;
    }

    button.disabled = true;
    status.textContent = `Loading HS ${code.value} trade data for ${year.value}…`;
    results.replaceChildren();
    try {
      const response = await fetch(`/api/raw-materials/trade?hs_code=${encodeURIComponent(code.value)}&year=${encodeURIComponent(year.value)}`, {
        headers: { Accept: "application/json" },
        cache: "no-store"
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || `Trade data request failed (${response.status}).`);
      const observations = Array.isArray(payload.observations) ? payload.observations : [];
      if (!observations.length) {
        status.textContent = `No trade records were returned for HS ${code.value} in ${year.value}.`;
        return;
      }
      const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
      const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
      const amount = flow => {
        const record = observations.find(item => item.flowCode === flow);
        return record && hasTradeNumber(record.valueUsd) ? currency.format(Number(record.valueUsd)) : "No record";
      };
      const weight = flow => {
        const record = observations.find(item => item.flowCode === flow);
        return record && hasTradeNumber(record.netWeightKg)
          ? `${number.format(Number(record.netWeightKg) / 1000)} tonnes`
          : "Not reported";
      };
      results.innerHTML = `<div class="pilot-room-trade-metrics">
        <article><span>Imports · ${escapeHtml(year.value)}</span><strong>${amount("M")}</strong><small>${weight("M")}</small></article>
        <article><span>Exports · ${escapeHtml(year.value)}</span><strong>${amount("X")}</strong><small>${weight("X")}</small></article>
      </div>`;
      status.textContent = `Nigeria · HS ${code.value} · ${year.value} · USD trade values; quantity where reported.`;
    } catch (error) {
      console.error("Could not load UN Comtrade trade data:", error);
      status.textContent = error instanceof Error ? error.message : "Trade data could not be loaded.";
    } finally {
      button.disabled = false;
    }
  }

  function hasTradeNumber(value) {
    return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  }

  function fact(label, value) {
    return `<div class="pilot-room-fact"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || missing)}</strong></div>`;
  }

  function investorEvidenceList(deal) {
    const status = deal.isDemo ? "Demo · not supplied" : "Not linked";
    return `<div class="pilot-room-evidence-list">
      ${[
        "RMRDC-approved NDA agreement for review and signature",
        "Pilot-plant walkthrough video and operating footage",
        "Patent application / grant, ownership and maintenance records",
        "Independent laboratory reports and pilot-run logs",
        "Engineering package: process flow, equipment and plant layout",
        "Detailed financial model, cost build-up and supplier quotations",
        "Raw-material verification, supplier diligence and logistics",
        "Buyer validation, letters of intent and commercial terms",
        "Regulatory, safety and environmental evidence"
      ].map(label => `<div class="pilot-room-document-status"><span>${label}</span><strong>${status}</strong></div>`).join("")}
    </div>`;
  }

  function investorAccessPanel() {
    return `<section class="pilot-room-access-card" aria-label="NDA and investor access">
      <span class="pilot-room-access-badge">NDA required</span>
      <h3>Request full investor access</h3>
      <p>Sign in or create an investor account to begin an access request. RMRDC must provide the approved NDA and authorize access before restricted files can be viewed.</p>
      <a class="pilot-room-access-button" href="/login.html?role=investor">Login / Sign up to view full data room</a>
      <small>Creating an account does not sign the NDA or automatically unlock confidential documents.</small>
    </section>`;
  }

  function loadPageFlip() {
    if (window.St?.PageFlip) return Promise.resolve(window.St.PageFlip);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/page-flip@2.0.7/dist/js/page-flip.browser.min.js";
      script.onload = () => window.St?.PageFlip ? resolve(window.St.PageFlip) : reject(new Error("PageFlip did not initialize."));
      script.onerror = () => reject(new Error("Could not load PageFlip."));
      document.head.appendChild(script);
    });
  }

  function updatePage(index, pages) {
    currentIndex = Math.max(0, Math.min(pages.length - 1, index));
    const visibleEnd = singlePageMode ? currentIndex : Math.min(currentIndex + 1, pages.length - 1);
    position.textContent = singlePageMode
      ? `Page ${currentIndex + 1} of ${pages.length}`
      : `Pages ${currentIndex + 1}–${visibleEnd + 1} of ${pages.length}`;
    previous.disabled = currentIndex === 0;
    next.disabled = currentIndex === pages.length - 1;
    chapters.querySelectorAll("button").forEach((button, buttonIndex) => {
      if (buttonIndex === currentIndex) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
      button.classList.toggle("is-in-spread", buttonIndex >= currentIndex && buttonIndex <= visibleEnd);
    });
  }

  async function renderBook(deal) {
    if (pageFlip) {
      pageFlip.destroy();
      pageFlip = null;
    }
    if (!stage.isConnected) {
      const replacement = document.createElement("div");
      replacement.className = "pilot-book-stage";
      replacement.id = "pilotRoomStage";
      chapters.insertAdjacentElement("afterend", replacement);
      stage = replacement;
    }
    stage.classList.remove("is-single-page-mode", "is-reading-mode");
    const bookPages = chaptersFor(deal);
    stage.innerHTML = bookPages.map((chapter, index) => `
      <section class="pilot-book-page pilot-room-page">
        ${chapter.markup}
        <span class="pilot-room-page-number">${String(index + 1).padStart(2, "0")}</span>
      </section>`).join("");
    const pages = [...stage.querySelectorAll(".pilot-book-page")];
    chapters.innerHTML = bookPages.map((chapter, index) =>
      `<button type="button" data-chapter="${index}">${escapeHtml(chapter.title)}</button>`).join("");
    chapters.querySelectorAll("[data-chapter]").forEach(button => button.addEventListener("click", () => {
      const target = Number(button.dataset.chapter);
      if (pageFlip) pageFlip.turnToPage(target);
      else showMobilePage(target, pages);
    }));
    window.RMRDCPilotMedia?.bindImages(stage);
    bindTradePanels(stage);

    const usePortrait = window.innerWidth < 760;
    singlePageMode = usePortrait;
    if (usePortrait) {
      stage.classList.add("is-single-page-mode");
      showMobilePage(currentIndex, pages);
      return;
    }

    try {
      const PageFlip = await loadPageFlip();
      const bounds = stage.getBoundingClientRect();
      pageFlip = new PageFlip(stage, {
        width: Math.max(180, Math.floor(bounds.width / 2)),
        height: Math.max(220, Math.floor(bounds.height)),
        size: "stretch",
        minWidth: 180,
        maxWidth: 1800,
        minHeight: 220,
        maxHeight: 1800,
        maxShadowOpacity: 0.3,
        showCover: false,
        usePortrait: false,
        mobileScrollSupport: false,
        flippingTime: 650
      });
      pageFlip.loadFromHTML(pages);
      pageFlip.on("flip", event => updatePage(event.data, pages));
      updatePage(0, pages);
    } catch (error) {
      console.warn("Interactive page turning is unavailable; using a reading view.", error);
      stage.classList.add("is-reading-mode");
      pages.forEach(page => { page.hidden = false; });
      position.textContent = "Reading view · all chapters";
      previous.hidden = true;
      next.hidden = true;
    }
  }

  function showMobilePage(index, pages) {
    pages.forEach((page, pageIndex) => { page.hidden = pageIndex !== index; });
    updatePage(index, pages);
  }

  function selectDeal(dealId) {
    const deal = deals.find(item => item.id === dealId);
    if (!deal) throw new Error("The selected pilot opportunity was not found.");
    title.textContent = `${deal.title}${deal.isDemo ? " · DEMO" : ""} · Data Room Preview`;
    summary.textContent = deal.isDemo
      ? "10-page illustrative business-model demo with charts, a sourcing map and diligence categories."
      : "Structured diligence chapters from the existing pilot record. Unavailable evidence is clearly identified.";
    notice.textContent = deal.isDemo
      ? "This demo's figures, charts, map and statuses are illustrative, not verified RMRDC project data. Confidential investor documents remain restricted."
      : "This preview uses the existing RMRDC pilot record; figures are not independently validated. Confidential investor documents remain restricted.";
    currentIndex = 0;
    previous.hidden = false;
    next.hidden = false;
    status.textContent = deal.isDemo
      ? "DEMO mode · all Natural Fibre Composite Panels figures and scenarios are illustrative"
      : "Pilot-record preview · confidential investor files remain restricted";
    renderBook(deal);
  }

  async function initialize() {
    try {
      const result = await fetch("/api/rmrdc-pilot-data", { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!result.ok) throw new Error(`Pilot records could not be loaded (${result.status}).`);
      const data = await result.json();
      if (!Array.isArray(data?.pilotDeals)) throw new Error("Pilot record data is unavailable.");
      const patentDeals = (Array.isArray(data.patentCatalog) ? data.patentCatalog : []).map(record => ({
        id: `patent-catalog-${record.sn}`,
        title: record.title,
        sector: record.sector,
        patent: record.patent,
        relevance: record.relevance,
        state: missing,
        capex: missing,
        margin: missing,
        payback: missing,
        ioRatio: missing,
        loiStatus: missing,
        isPatentRecord: true
      }));
      deals = [demoDeal, ...data.pilotDeals, ...patentDeals];
      select.innerHTML = deals.map(deal => `<option value="${escapeHtml(deal.id)}">${escapeHtml(deal.title)}${deal.isDemo ? " · DEMO" : ""}</option>`).join("");
      const requestedDealId = new URLSearchParams(window.location.search).get("deal");
      const initialDeal = requestedDealId
        ? deals.find(item => item.id === requestedDealId)
        : demoDeal;
      if (!initialDeal) throw new Error("The requested pilot opportunity was not found.");
      select.value = initialDeal.id;
      select.addEventListener("change", () => selectDeal(select.value));
      previous.addEventListener("click", () => {
        if (pageFlip) pageFlip.flipPrev();
        else showMobilePage(currentIndex - 1, [...stage.querySelectorAll(".pilot-book-page")]);
      });
      next.addEventListener("click", () => {
        if (pageFlip) pageFlip.flipNext();
        else showMobilePage(currentIndex + 1, [...stage.querySelectorAll(".pilot-book-page")]);
      });
      document.addEventListener("keydown", event => {
        if (event.key === "ArrowLeft" && pageFlip) pageFlip.flipPrev();
        if (event.key === "ArrowRight" && pageFlip) pageFlip.flipNext();
      });
      window.addEventListener("resize", () => selectDeal(select.value), { passive: true });
      selectDeal(initialDeal.id);
    } catch (error) {
      console.error("Could not initialize the pilot data room preview:", error);
      status.textContent = "The staff preview could not be loaded. Please verify access and try again.";
    }
  }

  initialize();
})();
