import type { MetadataRoute } from "next";
import pilotData from "../src/data/rmrdcPilotData.json";

const SITE_URL = "https://rmrdc-cas.com.ng";

export default function sitemap(): MetadataRoute.Sitemap {
  const publicPaths = [
    "/",
    "/about.html",
    "/contact.html",
    "/cas-bulletin.html",
    "/intelligence.html",
    "/researcher-portal.html",
    "/investor-portal.html",
    "/fabricator-portal.html",
    "/raw-materials/",
    "/ai-librarian.html",
    "/pilot-plants.html",
    "/patent-catalog.html"
  ];
  const pilotPlantPaths = pilotData.pilotDeals.map(deal =>
    `/pilot-plants/${encodeURIComponent(deal.id)}.html`
  );
  const patentPaths = pilotData.patentCatalog.map(patent => `/patents/${patent.sn}.html`);

  return [...publicPaths, ...pilotPlantPaths, ...patentPaths].map(pathname => ({
    url: `${SITE_URL}${pathname}`,
    changeFrequency: "weekly",
    priority: pathname === "/" ? 1 : 0.7
  }));
}
