(() => {
  document.addEventListener("DOMContentLoaded", () => {
    const input = document.getElementById("tradeHsInput");
    const year = document.getElementById("tradeYear");
    const form = document.getElementById("rawMaterialTradeForm");
    const button = document.getElementById("tradeSearchButton");
    const status = document.getElementById("tradeResultState");
    const result = document.getElementById("tradeResult");
    if (!input || !year || !button || !status || !result) return;

    const hasNumber = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
    const formatUsd = value => hasNumber(value)
      ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Number(value))
      : "No record";
    const formatWeight = value => hasNumber(value)
      ? `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Number(value) / 1000)} tonnes`
      : "Quantity not reported";

    async function loadTradeData() {
      const hsCode = input.value.trim();
      if (!/^\d{2,6}$/.test(hsCode)) {
        status.textContent = "Enter a valid 2–6 digit HS code.";
        result.hidden = true;
        return;
      }

      button.disabled = true;
      result.hidden = true;
      status.textContent = `Loading Nigeria trade data for HS ${hsCode} (${year.value})…`;
      try {
        const response = await fetch(`/api/raw-materials/trade?hs_code=${encodeURIComponent(hsCode)}&year=${encodeURIComponent(year.value)}`, {
          headers: { Accept: "application/json" },
          cache: "no-store"
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || `Trade data request failed (${response.status}).`);
        const observations = Array.isArray(payload.observations) ? payload.observations : [];
        if (!observations.length) {
          status.textContent = `No trade records were returned for HS ${hsCode} in ${year.value}.`;
          return;
        }

        const imports = observations.find(record => record.flowCode === "M");
        const exports = observations.find(record => record.flowCode === "X");
        document.getElementById("tradeHsCode").textContent = `HS ${hsCode} · ${year.value}`;
        document.getElementById("tradeImports").textContent = formatUsd(imports?.valueUsd);
        document.getElementById("tradeImportQuantity").textContent = formatWeight(imports?.netWeightKg);
        document.getElementById("tradeExports").textContent = formatUsd(exports?.valueUsd);
        document.getElementById("tradeExportQuantity").textContent = formatWeight(exports?.netWeightKg);
        result.hidden = false;
        status.textContent = `Nigeria · world total · ${payload.source} annual trade statistics.`;
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : "Trade data could not be loaded.";
      } finally {
        button.disabled = false;
      }
    }

    form?.addEventListener("submit", event => {
      event.preventDefault();
      loadTradeData();
    });
    if (!form) button.addEventListener("click", loadTradeData);
    input.addEventListener("keydown", event => {
      if (event.key === "Enter") loadTradeData();
    });
    loadTradeData();
  });
})();
