(() => {
  const fallback = "/images/pilot-plants/fallback.svg";
  const references = {
    "kaolin-01": {
      src: "/images/pilot-plants/kaolin-pilot.jpg",
      alt: "Kaolin deposit used as feedstock for the calcination opportunity.",
      note: ""
    },
    "chitosan-02": {
      src: "/images/pilot-plants/demo-laboratory.jpg",
      alt: "Laboratory and processing reference for chitosan coating technology.",
      note: ""
    },
    "shea-03": {
      src: "/images/pilot-plants/demo-process-engineer.jpg",
      alt: "Process-engineering reference for a shea stearic-acid unit.",
      note: ""
    },
    "talc-04": {
      src: "/images/pilot-plants/talc-pilot.jpg",
      alt: "Processed talc sample associated with the beneficiation opportunity.",
      note: ""
    },
    "artemisinin-05": {
      src: "/images/pilot-plants/phytomachine-pilot.jpg",
      alt: "RMRDC phytomedicine reference image.",
      note: ""
    },
    "rice-husk-06": {
      src: "/images/pilot-plants/demo-chemical-engineer.jpg",
      alt: "Chemical-processing reference for rice-husk sodium silicate.",
      note: ""
    },
    "patent-catalog-15": {
      src: "/images/pilot-plants/copper-sulphate-pilot.png",
      alt: "RMRDC copper sulphate project reference.",
      note: ""
    },
    "patent-catalog-21": {
      src: "/images/pilot-plants/moringa-pilot.jpg",
      alt: "RMRDC Moringa water-treatment project reference.",
      note: ""
    }
  };

  function illustrativeReferenceFor(deal) {
    const title = (deal?.title || "").toLowerCase();
    let image;
    let label;
    if (/pharma|medicine|herbal|diabet|nutraceutical|mushroom|lovastatin|starch|tacca|tuberculosis|artemis|phyt/.test(title)) {
      image = "demo-laboratory.jpg";
      label = "pharmaceutical or laboratory process";
    } else if (/weaving|textile|fibre|fabric|brake|gypsum|talc|mineral|lime|grinding|milling/.test(title)) {
      image = "demo-machinery.jpg";
      label = "manufacturing or material-processing";
    } else if (/sodium|caustic|copper|calcium|adhesive|resin|ink|silicate|paint|chemical|enzyme|saponification|soap/.test(title)) {
      image = "demo-chemical-engineer.jpg";
      label = "chemical or formulation process";
    } else if (/bio|ethanol|ferment|bioreactor|glucose|syrup|sugar|sorbitol|stirred tank|cattle feed|cassava|sorghum|dairy/.test(title)) {
      image = "demo-process-engineer.jpg";
      label = "bio-processing or fermentation";
    } else if (/cassava|acha|kilishi|food|flour|dry|feed|crop|seed|oil/.test(title)) {
      image = "demo-factory-floor.jpg";
      label = "agro-processing";
    } else if (/gas|sensor|chamber|pulse|electronic|controller|microcontroller|gas-sensing/.test(title)) {
      image = "demo-industrial-plant.jpg";
      label = "instrumentation or equipment";
    } else if (/naphtha|hydrotreat|refinery|hydrogenation|energy/.test(title)) {
      image = "demo-industrial-plant.jpg";
      label = "industrial processing";
    } else {
      image = "demo-industrial-plant.jpg";
      label = "industrial demonstration";
    }
    return {
      src: `/images/pilot-plants/${image}`,
      alt: `${label} reference for ${deal?.title || "the technology opportunity"}.`,
      note: "",
      isReference: true
    };
  }

  function forDeal(deal) {
    const reference = references[deal?.id];
    if (reference) return { ...reference, isReference: true };
    if (deal?.isPatentRecord) return illustrativeReferenceFor(deal);
    return {
      src: fallback,
      alt: `Illustrative placeholder for ${deal?.title || "RMRDC pilot opportunity"}.`,
      note: "",
      isReference: false
    };
  }

  function bindImages(container) {
    container.querySelectorAll("[data-pilot-image]").forEach(image => {
      image.addEventListener("error", () => {
        image.hidden = true;
        image.closest(".pilot-image-frame, .pilot-book-cover-image")?.classList.add("is-image-fallback");
      }, { once: true });
    });
  }

  window.RMRDCPilotMedia = Object.freeze({ forDeal, bindImages });
})();
