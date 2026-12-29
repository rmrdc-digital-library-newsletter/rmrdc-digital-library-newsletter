import pilotData from "../src/data/rmrdcPilotData.json";

const SITE_NAME = "RMRDC Research-to-Industry Intelligence Platform";

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character] ?? character);
}

function jsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function renderDocument(title: string, description: string, content: string, structuredData: unknown, stylesheet?: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="stylesheet" href="/css/seo-catalog.css">
  ${stylesheet ? `<link rel="stylesheet" href="${escapeHtml(stylesheet)}">` : ""}
  <script type="application/ld+json">${jsonLd(structuredData)}</script>
</head>
<body>
  <header class="seo-catalog-header">
    <a class="seo-catalog-brand" href="/" aria-label="${SITE_NAME}">
      <img src="/assets/rmrdc-logo.png" alt="RMRDC logo" loading="lazy">
      <span><strong>RMRDC</strong><small>Research-to-Industry Intelligence</small></span>
    </a>
    <nav aria-label="Main navigation">
      <a href="/">Home</a>
      <a href="/pilot-plants.html">Pilot plants</a>
      <a href="/patent-catalog.html">Patent catalogue</a>
      <a href="/ai-librarian.html">AI Librarian</a>
    </nav>
  </header>
  ${content}
  <footer class="seo-catalog-footer">Raw Materials Research and Development Council • Nigeria</footer>
  <script src="/js/catalog-search.js" defer></script>
</body>
</html>`;
}

function listSchema(name: string, description: string, items: Array<{ name: string; url: string; description: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    description,
    publisher: {
      "@type": "GovernmentOrganization",
      name: "Raw Materials Research and Development Council",
      url: "https://rmrdc-cas.com.ng/"
    },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: items.length,
      itemListElement: items.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        description: item.description,
        url: item.url
      }))
    }
  };
}

function renderPilotPlantsList(): string {
  const summaryByDealId = new Map(pilotData.updates.map(update => [update.dealId, update.summary]));
  const items = pilotData.pilotDeals.map(deal => ({
    name: deal.title,
    url: `https://rmrdc-cas.com.ng/pilot-plants/${encodeURIComponent(deal.id)}.html`,
    description: summaryByDealId.get(deal.id) ?? `${deal.title} is an RMRDC commercial pilot-plant opportunity.`
  }));
  const cards = pilotData.pilotDeals.map(deal => `
    <article class="seo-catalog-card" data-catalog-entry>
      <p class="seo-catalog-kicker">${escapeHtml(deal.sector)}</p>
      <h2><a href="/pilot-plants/${encodeURIComponent(deal.id)}.html">${escapeHtml(deal.title)}</a></h2>
      <dl>
        <div><dt>Patent reference</dt><dd>${escapeHtml(deal.patent)}</dd></div>
        <div><dt>Location</dt><dd>${escapeHtml(deal.state)}</dd></div>
        <div><dt>Engagement pathway</dt><dd>${escapeHtml(deal.dealStructure)}</dd></div>
      </dl>
      <p>${escapeHtml(summaryByDealId.get(deal.id) ?? "RMRDC pilot-plant opportunity.")}</p>
    </article>`).join("");
  const description = "Explore RMRDC commercial pilot plants by technology, patent reference, sector and Nigerian location.";
  const content = `<main class="seo-catalog-main">
    <p class="seo-catalog-kicker">RMRDC COMMERCIALISATION</p>
    <h1>Commercial Pilot Plants</h1>
    <p class="seo-catalog-intro">${description}</p>
    <form class="seo-catalog-search" role="search">
      <label for="catalogSearch">Search pilot plants</label>
      <input id="catalogSearch" type="search" data-catalog-search placeholder="Search title, patent, sector or location">
    </form>
    <p class="seo-catalog-count" aria-live="polite"></p>
    <section class="seo-catalog-grid" aria-label="RMRDC commercial pilot plants">${cards}</section>
    <p class="seo-catalog-empty" hidden>No pilot plants match your search.</p>
    <p class="seo-catalog-related">Explore the <a href="/patent-catalog.html">RMRDC patent and technology catalogue</a>.</p>
  </main>`;
  return renderDocument("Commercial Pilot Plants | RMRDC", description, content,
    listSchema("RMRDC Commercial Pilot Plants", description, items));
}

function renderPatentCatalogList(): string {
  const items = pilotData.patentCatalog.map(patent => ({
    name: patent.title,
    url: `https://rmrdc-cas.com.ng/patents/${patent.sn}.html`,
    description: patent.relevance
  }));
  const cards = pilotData.patentCatalog.map((patent, index) => `
    <article class="pilot-deal-card patent-catalog-card" data-catalog-entry${index >= 6 ? " hidden" : ""}>
      <div class="pilot-image-frame pilot-deal-image is-image-fallback">
        <div class="pilot-image-fallback" aria-hidden="true">
          <span>RMRDC PATENT</span>
          <b>${escapeHtml(patent.patent)}</b>
        </div>
        <span class="pilot-patent-badge">${escapeHtml(patent.patent)}</span>
      </div>
      <div class="pilot-deal-body patent-catalog-body">
        <span class="pilot-sector-tag">${escapeHtml(patent.sector)}</span>
        <h3><a href="/patents/${patent.sn}.html">${escapeHtml(patent.title)}</a></h3>
        <p class="pilot-deal-location">Serial No. ${escapeHtml(patent.sn)} · RMRDC Patent</p>
        <p class="patent-card-summary">${escapeHtml(patent.relevance)}</p>
        <a class="pilot-view-deal" href="/patents/${patent.sn}.html">View Patent Details <span aria-hidden="true">→</span></a>
      </div>
    </article>`).join("");
  const description = "Search RMRDC patent records by title, patent number, sector and industrial relevance.";
  const content = `<main class="seo-catalog-main">
    <p class="seo-catalog-kicker">RMRDC TECHNOLOGY PORTFOLIO</p>
    <h1>Patent and Technology Catalogue</h1>
    <p class="seo-catalog-intro">${description}</p>
    <form class="seo-catalog-search" role="search">
      <label for="catalogSearch">Search the patent catalogue</label>
      <input id="catalogSearch" type="search" data-catalog-search placeholder="Search title, patent number, sector or relevance">
    </form>
    <p class="seo-catalog-count" aria-live="polite">${Math.min(6, pilotData.patentCatalog.length)} of ${pilotData.patentCatalog.length} patents</p>
    <section class="seo-catalog-grid pilot-deal-grid" aria-label="RMRDC patents">${cards}</section>
    <p class="seo-catalog-empty" hidden>No patents match your search.</p>
    <nav class="seo-catalog-pagination" aria-label="Patent catalogue pages">
      <button id="catalogPrevious" type="button" aria-label="Previous page" disabled>← Previous</button>
      <p id="catalogPageStatus" aria-live="polite">Page 1 of ${Math.ceil(pilotData.patentCatalog.length / 6)} · Showing 1–6 of ${pilotData.patentCatalog.length} patents</p>
      <button id="catalogNext" type="button" aria-label="Next page">Next →</button>
    </nav>
  </main>`;
  return renderDocument("RMRDC Patent and Technology Catalogue", description, content,
    listSchema("RMRDC Patent and Technology Catalogue", description, items), "/css/pilot-plants.css");
}

function renderPilotPlantDetail(id: string): string | null {
  const deal = pilotData.pilotDeals.find(item => item.id === id);
  if (!deal) return null;
  const summary = pilotData.updates.find(update => update.dealId === deal.id)?.summary ??
    `${deal.title} is an RMRDC commercial pilot-plant opportunity.`;
  const title = `${deal.title} | RMRDC Pilot Plant`;
  const description = `${summary} Sector: ${deal.sector}. Location: ${deal.state}.`;
  const content = `<main class="seo-catalog-main">
    <p class="seo-catalog-kicker">RMRDC COMMERCIAL PILOT PLANT</p>
    <h1>${escapeHtml(deal.title)}</h1>
    <p class="seo-catalog-intro">${escapeHtml(summary)}</p>
    <dl class="seo-catalog-facts">
      <div><dt>Patent reference</dt><dd>${escapeHtml(deal.patent)}</dd></div>
      <div><dt>Sector</dt><dd>${escapeHtml(deal.sector)}</dd></div>
      <div><dt>Location</dt><dd>${escapeHtml(deal.state)}</dd></div>
      <div><dt>Engagement pathway</dt><dd>${escapeHtml(deal.dealStructure)}</dd></div>
      <div><dt>Process overview</dt><dd>${escapeHtml(deal.ioRatio)}</dd></div>
    </dl>
    <p class="seo-catalog-related"><a href="/pilot-plants.html">Browse all commercial pilot plants</a> · <a href="/patent-catalog.html">Search the patent catalogue</a></p>
  </main>`;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: deal.title,
    description,
    identifier: deal.patent,
    about: deal.sector,
    publisher: {
      "@type": "GovernmentOrganization",
      name: "Raw Materials Research and Development Council",
      url: "https://rmrdc-cas.com.ng/"
    }
  };
  return renderDocument(title, description, content, structuredData);
}

function renderPatentDetail(serialNumber: number): string | null {
  const patent = pilotData.patentCatalog.find(item => item.sn === serialNumber);
  if (!patent) return null;
  const title = `${patent.title} | RMRDC Patent Catalogue`;
  const description = `${patent.relevance} Sector: ${patent.sector}. Patent number: ${patent.patent}.`;
  const content = `<main class="seo-catalog-main">
    <p class="seo-catalog-kicker">RMRDC PATENT AND TECHNOLOGY CATALOGUE</p>
    <h1>${escapeHtml(patent.title)}</h1>
    <p class="seo-catalog-intro">${escapeHtml(patent.relevance)}</p>
    <dl class="seo-catalog-facts">
      <div><dt>Patent number</dt><dd>${escapeHtml(patent.patent)}</dd></div>
      <div><dt>Sector</dt><dd>${escapeHtml(patent.sector)}</dd></div>
    </dl>
    <p class="seo-catalog-related"><a href="/patent-catalog.html">Browse the full RMRDC patent catalogue</a></p>
  </main>`;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: patent.title,
    description,
    identifier: patent.patent,
    about: patent.sector,
    publisher: {
      "@type": "GovernmentOrganization",
      name: "Raw Materials Research and Development Council",
      url: "https://rmrdc-cas.com.ng/"
    }
  };
  return renderDocument(title, description, content, structuredData);
}

export function renderCatalogPage(relativePath: string): string | null {
  if (relativePath === "pilot-plants.html") return renderPilotPlantsList();
  if (relativePath === "patent-catalog.html") return renderPatentCatalogList();

  const pilotMatch = relativePath.match(/^pilot-plants\/([a-z0-9-]+)\.html$/i);
  if (pilotMatch) return renderPilotPlantDetail(pilotMatch[1]);

  const patentMatch = relativePath.match(/^patents\/(\d+)\.html$/i);
  if (patentMatch) return renderPatentDetail(Number(patentMatch[1]));

  return null;
}
