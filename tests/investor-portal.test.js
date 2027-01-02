const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const dashboardScript = fs.readFileSync(path.join(root, "public", "js", "raw-material-trade.js"), "utf8");
const portalScript = fs.readFileSync(path.join(root, "public", "portal.js"), "utf8");

function createDashboard(fetchImpl) {
  const elements = new Map();
  const ids = [
    "tradeHsInput",
    "tradeYear",
    "tradeSearchButton",
    "tradeResultState",
    "tradeResult",
    "tradeHsCode",
    "tradeImports",
    "tradeImportQuantity",
    "tradeExports",
    "tradeExportQuantity"
  ];

  for (const id of ids) {
    elements.set(id, {
      id,
      hidden: id === "tradeResult",
      textContent: "",
      value: 0,
      disabled: false,
      handlers: {},
      addEventListener(type, handler) {
        this.handlers[type] = handler;
      }
    });
  }
  elements.get("tradeHsInput").value = "250700";
  elements.get("tradeYear").value = "2024";

  const documentHandlers = {};
  const document = {
    getElementById(id) {
      return elements.get(id) || null;
    },
    addEventListener(type, handler) {
      documentHandlers[type] = handler;
    }
  };

  vm.runInNewContext(dashboardScript, {
    document,
    fetch: fetchImpl,
    console
  });
  documentHandlers.DOMContentLoaded();
  return elements;
}

test("investor raw-material dashboard displays Comtrade trade value and quantity", async () => {
  let requestedUrl = "";
  const elements = createDashboard(async url => {
    requestedUrl = url;
    return {
      ok: true,
      json: async () => ({
        source: "UN Comtrade",
        observations: [
          { flowCode: "M", valueUsd: 5741004.71, netWeightKg: 12870308.12 },
          { flowCode: "X", valueUsd: 1000000, netWeightKg: 5000000 }
        ]
      })
    };
  });

  await elements.get("tradeSearchButton").handlers.click();

  assert.equal(requestedUrl, "/api/raw-materials/trade?hs_code=250700&year=2024");
  assert.equal(elements.get("tradeHsCode").textContent, "HS 250700 · 2024");
  assert.equal(elements.get("tradeImports").textContent, "$5,741,005");
  assert.equal(elements.get("tradeImportQuantity").textContent, "12,870 tonnes");
  assert.equal(elements.get("tradeExports").textContent, "$1,000,000");
  assert.equal(elements.get("tradeResult").hidden, false);
});

test("investor raw-material dashboard reports missing trade records without inventing values", async () => {
  const elements = createDashboard(async () => ({ ok: true, json: async () => ({ observations: [] }) }));

  await elements.get("tradeSearchButton").handlers.click();

  assert.equal(elements.get("tradeResult").hidden, true);
  assert.match(elements.get("tradeResultState").textContent, /No trade records/);
});

test("investor raw-material dashboard does not display missing values as zero", async () => {
  const elements = createDashboard(async () => ({
    ok: true,
    json: async () => ({
      observations: [
        { flowCode: "M", valueUsd: null, netWeightKg: null },
        { flowCode: "X", valueUsd: 0, netWeightKg: 0 }
      ]
    })
  }));

  await elements.get("tradeSearchButton").handlers.click();

  assert.equal(elements.get("tradeImports").textContent, "No record");
  assert.equal(elements.get("tradeImportQuantity").textContent, "Quantity not reported");
  assert.equal(elements.get("tradeExports").textContent, "$0");
  assert.equal(elements.get("tradeExportQuantity").textContent, "0 tonnes");
});

test("investor opportunity modal links Lean Canvas only through approved records", () => {
  const portal = fs.readFileSync(path.join(root, "public", "portal.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "legacy-pages", "investor-portal.html"), "utf8");
  const rootHtml = fs.readFileSync(path.join(root, "investor-portal.html"), "utf8");
  const opportunityPage = fs.readFileSync(path.join(root, "legacy-pages", "investor-opportunity.html"), "utf8");
  const rawMaterialsPage = fs.readFileSync(path.join(root, "legacy-pages", "raw-materials", "index.html"), "utf8");

  assert.match(portal, /public_technology_opportunities/);
  assert.match(portal, /investor-opportunity\.html\?id=/);
  assert.match(html, /id="investorLeanCanvasLink"/);
  assert.doesNotMatch(rootHtml, /raw-material-data-card|raw-material-trade\.js/);
  assert.doesNotMatch(html, /raw-material-data-card|raw-material-trade\.js/);
  assert.match(rootHtml, /personalized-recommendations\.js/);
  assert.doesNotMatch(rootHtml, /NISSRAMP/);
  assert.doesNotMatch(rootHtml, /CAS Intelligence Alerts|id="matches"/);
  assert.doesNotMatch(html, /CAS Intelligence Alerts|id="matches"/);
  assert.match(rawMaterialsPage, /class="container raw-material-trade-card"/);
  assert.match(rawMaterialsPage, /id="tradeHsInput"/);
  assert.match(rawMaterialsPage, /<script src="\.\.\/js\/raw-material-trade\.js"><\/script>/);
  assert.match(opportunityPage, /Lean Canvas business model/);
  assert.match(opportunityPage, /Revenue projection &amp; scenarios/);
});

test("investor catalogue View buttons open a listing-based flipbook brief", () => {
  const documentHandlers = [];
  const navigations = [];
  const title = "Natural Fibre Composite Panels";
  const values = [
    title,
    "Kenaf / sawdust",
    "TRL 6",
    "Pending",
    "Investor Brief",
    "High",
    "96%"
  ];
  const row = {
    cells: values.map(textContent => ({ textContent })),
    dataset: { sectors: "Construction Materials" },
    querySelector(selector) {
      if (selector === ".tech-title") return { textContent: title };
      if (selector === ".tech-sub") return { textContent: "Construction Materials • RMRDC Research Centre" };
      return null;
    }
  };
  const button = {
    textContent: "View",
    dataset: { openTitle: title },
    closest(selector) {
      return selector === "tr" ? row : null;
    }
  };
  const document = {
    addEventListener(type, handler) {
      documentHandlers.push({ type, handler });
    },
    getElementById() {
      return null;
    },
    querySelectorAll(selector) {
      return selector.startsWith("#opportunityRows") ? [button] : [];
    }
  };
  const window = {
    location: {
      assign(url) {
        navigations.push(url);
      }
    }
  };
  vm.runInNewContext(portalScript, { document, window, URLSearchParams, console });

  const event = {
    target: {
      classList: { contains: () => false },
      closest(selector) {
        return selector.includes("[data-open-title]") ? button : null;
      }
    },
    preventDefault() {}
  };
  documentHandlers
    .filter(({ type }) => type === "click")
    .forEach(({ handler }) => handler(event));

  assert.equal(navigations.length, 1);
  const destination = new URL(navigations[0], "https://rmrdc.test");
  assert.equal(destination.pathname, "/pilot-book.html");
  assert.equal(destination.searchParams.get("technology"), title);
  assert.equal(destination.searchParams.get("material"), "Kenaf / sawdust");
  assert.equal(destination.searchParams.get("trl"), "TRL 6");
  assert.equal(destination.searchParams.get("match"), "96%");
  assert.equal(button.textContent, "View full");

  const bookScript = fs.readFileSync(path.join(root, "public", "js", "pilot-book.js"), "utf8");
  assert.match(bookScript, /params\.get\("technology"\)/);
  assert.match(bookScript, /initializePageFlip\(PageFlip, opportunity\)/);
});

