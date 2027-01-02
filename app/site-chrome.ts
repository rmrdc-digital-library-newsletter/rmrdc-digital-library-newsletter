const SITE_URL = "https://rmrdc-cas.com.ng";
const SITE_NAME = "RMRDC Research-to-Industry Intelligence Platform";
const SOCIAL_IMAGE = `${SITE_URL}/assets/og-image.png`;

type PageMetadata = {
  title: string;
  description: string;
};

const PAGE_METADATA: Record<string, PageMetadata> = {
  "/": {
    title: "RMRDC Research-to-Industry Intelligence Platform",
    description: "Connect Nigerian research, raw materials, patents, pilot plants and industry through the Raw Materials Research and Development Council."
  },
  "/dashboard.html": {
    title: "User Dashboard | RMRDC Intelligence Platform",
    description: "Manage your RMRDC research library, saved publications, recommendations and account preferences."
  },
  "/user-dashboard.html": {
    title: "User Dashboard | RMRDC Intelligence Platform",
    description: "Manage your RMRDC research library, saved publications, recommendations and account preferences."
  },
  "/researcher-portal.html": {
    title: "Researcher Portal | RMRDC Intelligence Platform",
    description: "Submit research technologies, manage approved opportunities and connect RMRDC research with industry."
  },
  "/investor-portal.html": {
    title: "Investor Portal | RMRDC Intelligence Platform",
    description: "Discover RMRDC technologies, Nigerian pilot plants, patent opportunities and research-to-industry pathways."
  },
  "/fabricator-portal.html": {
    title: "Fabricator and Engineer Portal | RMRDC",
    description: "Connect engineering, fabrication and pilot-plant capabilities with RMRDC technology deployment opportunities."
  },
  "/raw-materials/": {
    title: "Nigerian Raw Material Profiles | RMRDC",
    description: "Explore Nigerian mineral and agricultural raw materials, locations, industrial uses and value-addition opportunities."
  },
  "/ai-librarian.html": {
    title: "AI Librarian | RMRDC Research Intelligence",
    description: "Explore RMRDC publications and research evidence with the AI Librarian, with answers linked to source records."
  },
  "/library-user-portal.html": {
    title: "Library User Portal | RMRDC Digital Library",
    description: "Search RMRDC publications, save research records and explore relevant knowledge resources."
  },
  "/viewer.html": {
    title: "RMRDC Publication Viewer | Digital Library",
    description: "Read RMRDC research publications and access bibliographic details in the digital library."
  },
  "/cas-bulletin.html": {
    title: "Research and Sector Intelligence | RMRDC",
    description: "Browse RMRDC current-awareness resources, research publications and sector intelligence."
  },
  "/pilot-plants.html": {
    title: "Commercial Pilot Plants | RMRDC",
    description: "Explore RMRDC commercial pilot plants, their technology sectors, patent references and Nigerian locations."
  },
  "/pilot-deal.html": {
    title: "RMRDC Pilot Deal & Data Room",
    description: "Review public details for an RMRDC pilot opportunity and request authorized access to its investor data room."
  },
  "/pilot-book.html": {
    title: "RMRDC Pilot Opportunity Brief",
    description: "Read a public RMRDC pilot opportunity brief and continue to its investor data room."
  },
  "/patent-catalog.html": {
    title: "RMRDC Patent and Technology Catalogue",
    description: "Search RMRDC patent records by title, patent number, sector and industrial relevance."
  }
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character] ?? character);
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function getAttribute(tag: string, attribute: string): string {
  const match = tag.match(new RegExp(`(?:^|\\s)${attribute}\\s*=\\s*(["'])(.*?)\\1`, "i"));
  return match?.[2]?.toLowerCase() ?? "";
}

function normalizeCanonicalPath(pathname: string): string {
  let canonicalPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (canonicalPath === "/index.html") return "/";
  if (canonicalPath.endsWith("/index.html")) {
    canonicalPath = `${canonicalPath.slice(0, -"/index.html".length)}/`;
  }
  return canonicalPath;
}

function removeExistingSeoTags(html: string): string {
  return html.replace(/<(meta|link)\b[^>]*>/gi, tag => {
    if (/^<link\b/i.test(tag) && getAttribute(tag, "rel") === "canonical") return "";
    if (/^<meta\b/i.test(tag)) {
      const name = getAttribute(tag, "name");
      const property = getAttribute(tag, "property");
      if (name === "description" || name === "robots" || name.startsWith("twitter:") || property.startsWith("og:")) {
        return "";
      }
    }
    return tag;
  });
}

function isPrivatePage(pathname: string): boolean {
  return /^\/(?:admin(?:\/|$)|api(?:\/|$)|auth(?:\/|$)|dashboard(?:\/|\.|$)|user-dashboard\.html$|login\.html$|subscribe\.html$|reset-password\.html$|raw-materials\/admin\.html$|dealroom-(?:fabricator|investor|researcher)\.html$|library-user-portal\.html$)/i
    .test(pathname);
}

function addClassToHeading(openingTag: string, className: string): string {
  const classMatch = openingTag.match(/(^|\s)class=(["'])(.*?)\2/i);
  if (!classMatch) return openingTag.replace(/\s*\/?>$/, ` class="${className}">`);
  const updatedClass = `${classMatch[3]} ${className}`.trim();
  return openingTag.replace(classMatch[0], `${classMatch[1]}class="${escapeHtml(updatedClass)}"`);
}

function normalizeBodyImages(markup: string): string {
  return markup.replace(/<img\b[^>]*>/gi, image => {
    let normalized = image;
    const hasAttribute = (name: string) => new RegExp(`(?:^|\\s)${name}\\s*=`, "i").test(normalized);
    if (!hasAttribute("alt") && getAttribute(normalized, "aria-hidden") !== "true" &&
        getAttribute(normalized, "role") !== "presentation") {
      const source = normalized.match(/\b(?:src|data-src)\s*=\s*(["'])(.*?)\1/i)?.[2] ?? "";
      const filename = source.split(/[/?#]/).filter(Boolean).pop()?.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
      const description = filename ? `${filename} image` : "RMRDC resource image";
      normalized = normalized.replace(/\s*\/?>$/, ending => ` alt="${escapeHtml(description)}"${ending}`);
    }

    const className = getAttribute(normalized, "class");
    const heroImage = /(?:^|\s)(?:hero|hero-image)(?:\s|$)/.test(className);
    if (!hasAttribute("loading") && !hasAttribute("fetchpriority") && !heroImage) {
      normalized = normalized.replace(/\s*\/?>$/, ending => ` loading="lazy"${ending}`);
    }
    return normalized;
  });
}

function normalizeBodyHeadings(markup: string, pathname: string, title: string): string {
  let normalized = normalizeBodyImages(markup);
  let headingIndex = 0;
  normalized = normalized.replace(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi, heading => {
    headingIndex += 1;
    if (headingIndex === 1) return heading;
    const demoted = heading.replace(/^<h1\b/i, "<h2").replace(/<\/h1>$/i, "</h2>");
    return demoted.replace(/^<h2\b[^>]*>/i, openingTag => addClassToHeading(openingTag, "seo-secondary-heading"));
  });

  if (!/<h1\b/i.test(normalized)) {
    const firstH2 = normalized.match(/<h2\b[^>]*>[\s\S]*?<\/h2>/i)?.[0];
    if (firstH2) {
      const promoted = firstH2
        .replace(/^<h2\b/i, "<h1")
        .replace(/<\/h2>$/i, "</h1>")
        .replace(/^<h1\b[^>]*>/i, openingTag => addClassToHeading(openingTag, "seo-main-heading"));
      normalized = normalized.replace(firstH2, promoted);
    } else {
      normalized = normalized.replace(/<body\b[^>]*>/i, openingTag =>
        `${openingTag}<h1 class="seo-main-heading">${escapeHtml(title)}</h1>`
      );
    }
  }

  if (pathname === "/researcher-portal.html" || pathname === "/fabricator-portal.html") {
    normalized = normalized.replace(
      /<section\b(?=[^>]*\bclass=["'][^"']*\bstats-row\b)[^>]*>/i,
      '<h2 class="seo-visually-hidden">Workspace overview</h2><h3 class="seo-visually-hidden">Summary metrics</h3>$&'
    );
  } else if (pathname === "/investor-portal.html" || pathname === "/library-user-portal.html") {
    normalized = normalized.replace(
      /<h3\b/i,
      '<h2 class="seo-visually-hidden">Workspace information</h2><h3'
    );
  }

  return normalized;
}

function normalizePageHeadings(html: string, pathname: string, title: string): string {
  return html.replace(/<body\b[^>]*>[\s\S]*<\/body>/i, body =>
    {
      const scripts: string[] = [];
      const markup = body.replace(/<script\b[\s\S]*?<\/script>/gi, script => {
        const marker = `\u0000SEO_SCRIPT_${scripts.length}\u0000`;
        scripts.push(script);
        return marker;
      });
      return normalizeBodyHeadings(markup, pathname, title)
        .replace(/\u0000SEO_SCRIPT_(\d+)\u0000/g, (_, index: string) => scripts[Number(index)]);
    }
  );
}

function homepageStructuredData(): string {
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "GovernmentOrganization",
        "@id": `${SITE_URL}/#organization`,
        name: "Raw Materials Research and Development Council",
        alternateName: "RMRDC",
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/assets/rmrdc-logo.png`,
        description: "Nigeria's Raw Materials Research and Development Council connects research, local raw materials and industrial development."
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: SITE_NAME,
        publisher: { "@id": `${SITE_URL}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${SITE_URL}/patent-catalog.html?q={search_term_string}`
          },
          "query-input": "required name=search_term_string"
        }
      }
    ]
  };
  return JSON.stringify(structuredData).replace(/</g, "\\u003c");
}

export function addSiteChrome(html: string, pathname = "/"): string {
  const canonicalPath = normalizeCanonicalPath(pathname);
  const metadata = PAGE_METADATA[canonicalPath];
  const currentTitle = decodeHtmlEntities(
    html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? ""
  );
  const currentDescription = decodeHtmlEntities(
    html.match(/<meta\b(?=[^>]*\bname=["']description["'])[^>]*\bcontent=["']([^"']*)["'][^>]*>/i)?.[1]?.trim() ?? ""
  );
  const title = metadata?.title || currentTitle || SITE_NAME;
  const description = metadata?.description || currentDescription ||
    `Explore ${title.replace(/\s*\|\s*RMRDC.*$/i, "")} through the RMRDC Research-to-Industry Intelligence Platform.`;
  const canonicalUrl = new URL(canonicalPath, SITE_URL).toString();
  const escapedTitle = escapeHtml(title);
  const escapedDescription = escapeHtml(description);
  const robots = isPrivatePage(canonicalPath) ? '<meta name="robots" content="noindex, nofollow">' : "";
  const verification = canonicalPath === "/" &&
    !/<meta\b(?=[^>]*\bname=["']google-site-verification["'])[^>]*>/i.test(html)
    ? '<meta name="google-site-verification" content="YOUR_VERIFICATION_CODE">'
    : "";
  const structuredData = canonicalPath === "/"
    ? `<script type="application/ld+json">${homepageStructuredData()}</script>`
    : "";
  const seoTags = [
    `<title>${escapedTitle}</title>`,
    `<meta name="description" content="${escapedDescription}">`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`,
    robots,
    verification,
    `<meta property="og:title" content="${escapedTitle}">`,
    `<meta property="og:description" content="${escapedDescription}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">`,
    `<meta property="og:image" content="${SOCIAL_IMAGE}">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${escapedTitle}">`,
    `<meta name="twitter:description" content="${escapedDescription}">`,
    `<meta name="twitter:image" content="${SOCIAL_IMAGE}">`,
    structuredData
  ].filter(Boolean).join("");
  const styles = '<link rel="stylesheet" href="/css/site-branding.css">';
  const scripts = [
    '<script src="/js/site-branding.js"></script>',
    '<script src="/js/site-accessibility.js"></script>',
    '<script src="/js/privacy-analytics.js"></script>',
    html.includes('js/site-menu.js') ? "" : '<script src="/js/site-menu.js"></script>',
    html.includes('js/portal-dropdown.js') ? "" : '<script src="/js/portal-dropdown.js"></script>'
  ].filter(Boolean).join("");
  const withTitle = /<title\b[^>]*>[\s\S]*?<\/title>/i.test(html)
    ? html.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, "")
    : html;
  const cleanHtml = normalizePageHeadings(removeExistingSeoTags(withTitle), canonicalPath, title);
  const discoveryLinks = canonicalPath === "/"
    ? '<nav class="seo-public-catalog-links" aria-label="Public RMRDC catalogues"><a href="/pilot-plants.html">Commercial Pilot Plants</a><a href="/patent-catalog.html">Patent and Technology Catalogue</a><a href="/raw-materials/">Raw Material Profiles</a></nav>'
    : "";

  return cleanHtml
    .replace(/<\/head>/i, `${seoTags}${styles}</head>`)
    .replace(/<\/body>/i, `${discoveryLinks}${scripts}</body>`);
}
