function displayValue(value, fallback = "Not provided by this record") {
  if (Array.isArray(value)) return value.length ? value.join(", ") : fallback;
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    return text || fallback;
  }
  return fallback;
}

async function searchNissramp() {
  const input = document.getElementById("nissrampHsInput");
  const button = document.getElementById("nissrampSearchButton");
  const state = document.getElementById("nissrampResultState");
  const result = document.getElementById("nissrampResult");
  if (!input || !button || !state || !result) return;

  const hsCode = input.value.trim();
  if (!hsCode) {
    state.textContent = "Enter an HS code to search NISSRAMP.";
    result.hidden = true;
    return;
  }

  button.disabled = true;
  state.textContent = "Searching NISSRAMP…";
  result.hidden = true;

  try {
    const response = await fetch(`/api/nissramp?hs_code=${encodeURIComponent(hsCode)}`, {
      headers: { Accept: "application/json" }
    });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || `NISSRAMP request failed (${response.status}).`);
    }

    const sourceLabel = payload.source === "live" ? "Live NISSRAMP source" : "Demo dataset";
    const matches = Array.isArray(payload.matches) ? payload.matches : [];
    if (!matches.length) {
      state.textContent = `No matching record found in the ${sourceLabel.toLowerCase()}.`;
      return;
    }

    const record = matches[0].record || {};
    const setText = (id, value) => {
      const element = document.getElementById(id);
      if (element) element.textContent = value;
    };

    setText("nissrampCommodity", displayValue(record.commodity_name || record.commodity));
    setText("nissrampHsCode", displayValue(record.hs_code, hsCode));
    setText("nissrampDependency", displayValue(record.import_dependency));
    setText("nissrampAvailability", displayValue(record.local_availability || record.primary_locations));
    setText("nissrampPatent", displayValue(record.rmrdc_patent));
    setText("nissrampCompliance", displayValue(record.compliance_status));
    setText("nissrampSourceBadge", sourceLabel);
    setText(
      "nissrampSourceNote",
      payload.warning || "Values are shown as returned by the NISSRAMP data source."
    );

    const chart = document.getElementById("nissrampDependencyChart");
    const progress = document.getElementById("nissrampDependencyProgress");
    const chartValue = document.getElementById("nissrampDependencyValue");
    const percentage = String(record.import_dependency ?? "").match(/\d+(?:\.\d+)?/);
    const numericValue = percentage ? Number(percentage[0]) : NaN;
    if (chart && progress && chartValue && Number.isFinite(numericValue) && numericValue >= 0 && numericValue <= 100) {
      chart.hidden = false;
      progress.value = numericValue;
      chartValue.textContent = `${numericValue}%`;
    } else if (chart) {
      chart.hidden = true;
    }

    result.hidden = false;
    state.textContent = `${matches.length} matching record${matches.length === 1 ? "" : "s"} · ${sourceLabel}.`;
  } catch (error) {
    state.textContent = error instanceof Error ? error.message : "Unable to search NISSRAMP.";
  } finally {
    button.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("nissrampSearchButton")?.addEventListener("click", searchNissramp);
  document.getElementById("nissrampHsInput")?.addEventListener("keydown", event => {
    if (event.key === "Enter") searchNissramp();
  });
});
