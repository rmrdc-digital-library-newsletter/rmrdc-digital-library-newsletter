const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const dashboardScript = fs.readFileSync(
  path.join(root, "public", "js", "nissramp-demo-dashboard.js"),
  "utf8"
);

function createDashboard(fetchImpl) {
  const elements = new Map();
  const ids = [
    "nissrampHsInput",
    "nissrampSearchButton",
    "nissrampResultState",
    "nissrampResult",
    "nissrampCommodity",
    "nissrampHsCode",
    "nissrampDependency",
    "nissrampAvailability",
    "nissrampPatent",
    "nissrampCompliance",
    "nissrampSourceBadge",
    "nissrampSourceNote",
    "nissrampDependencyChart",
    "nissrampDependencyProgress",
    "nissrampDependencyValue"
  ];

  for (const id of ids) {
    elements.set(id, {
      id,
      hidden: id === "nissrampResult" || id === "nissrampDependencyChart",
      textContent: "",
      value: 0,
      disabled: false,
      handlers: {},
      addEventListener(type, handler) {
        this.handlers[type] = handler;
      }
    });
  }
  elements.get("nissrampHsInput").value = "1108140000";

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

test("NISSRAMP dashboard labels its source and charts only a supplied percentage", async () => {
  let requestedUrl = "";
  const elements = createDashboard(async url => {
    requestedUrl = url;
    return {
      ok: true,
      json: async () => ({
        source: "live",
        matches: [{
          record: {
            commodity_name: "Industrial cassava starch",
            hs_code: "1108140000",
            import_dependency: "42%",
            primary_locations: ["Ogun", "Oyo"]
          }
        }]
      })
    };
  });

  await elements.get("nissrampSearchButton").handlers.click();

  assert.equal(requestedUrl, "/api/nissramp?hs_code=1108140000");
  assert.equal(elements.get("nissrampSourceBadge").textContent, "Live NISSRAMP source");
  assert.equal(elements.get("nissrampCommodity").textContent, "Industrial cassava starch");
  assert.equal(elements.get("nissrampAvailability").textContent, "Ogun, Oyo");
  assert.equal(elements.get("nissrampDependencyChart").hidden, false);
  assert.equal(elements.get("nissrampDependencyProgress").value, 42);
  assert.equal(elements.get("nissrampResult").hidden, false);
});

test("NISSRAMP dashboard omits an unsupported chart and shows unavailable fields", async () => {
  const elements = createDashboard(async () => ({
    ok: true,
    json: async () => ({
      source: "mock",
      warning: "Demo data is in use.",
      matches: [{ record: { commodity_name: "Sample commodity", hs_code: "1108140000" } }]
    })
  }));

  await elements.get("nissrampSearchButton").handlers.click();

  assert.equal(elements.get("nissrampSourceBadge").textContent, "Demo dataset");
  assert.equal(elements.get("nissrampSourceNote").textContent, "Demo data is in use.");
  assert.equal(elements.get("nissrampDependencyChart").hidden, true);
  assert.equal(elements.get("nissrampPatent").textContent, "Not provided by this record");
});

test("investor opportunity modal links Lean Canvas only through approved records", () => {
  const portal = fs.readFileSync(path.join(root, "public", "portal.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "legacy-pages", "investor-portal.html"), "utf8");
  const opportunityPage = fs.readFileSync(path.join(root, "legacy-pages", "investor-opportunity.html"), "utf8");

  assert.match(portal, /public_technology_opportunities/);
  assert.match(portal, /investor-opportunity\.html\?id=/);
  assert.match(html, /id="investorLeanCanvasLink"/);
  assert.match(opportunityPage, /Lean Canvas business model/);
  assert.match(opportunityPage, /Revenue projection &amp; scenarios/);
});

