import type { Express } from "express";
import { isFacilityIndexable } from "@shared/facility-seo";
import { careTypeDisplayNames } from "@shared/schema";
import { SERVICE_CITIES } from "@shared/seo";
import {
  activeCaregivers, activeLocations, publishedArticles, publishedFacilities, publishedPodcasts, publishedVideos,
} from "./data";
import { BASE_URL, esc } from "./html";

const STATIC_PATHS = [
  "/", "/services", "/caregivers", "/articles", "/resources", "/careers", "/apply", "/consultation",
  "/privacy-policy", "/terms-and-conditions", "/aging-resources", "/caregiver-resources", "/find-hospital",
  "/locations", "/videos", "/podcasts", "/facilities",
  ...["nursing-home", "assisted-living", "memory-care", "independent-living", "continuing-care", "hospice", "hospital"]
    .map((t) => `/facilities/${t}`),
  "/refer-a-friend", "/non-solicitation-policy",
  ...["home-care", "assisted-living", "nursing-homes", "memory-care", "hospice-palliative-care", "independent-living",
    ...Object.keys(careTypeDisplayNames)].map((t) => `/${t}/massachusetts`),
];

export function registerSitemap(app: Express) {
  app.get("/sitemap.xml", async (_req, res) => {
    try {
      const [locations, articles, facilities, podcasts, videos, caregivers] = await Promise.all([
        activeLocations(), publishedArticles(), publishedFacilities(), publishedPodcasts(), publishedVideos(), activeCaregivers(),
      ]);

      const url = (path: string, lastmod?: Date | string | null) =>
        `  <url><loc>${esc(BASE_URL + path)}</loc>${
          lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : ""
        }</url>`;

      const entries = [
        ...STATIC_PATHS
          .filter((p) => (p !== "/caregivers" || caregivers.length) && (p !== "/podcasts" || podcasts.length))
          .map((p) => url(p)),
        ...locations.flatMap((l) =>
          SERVICE_CITIES.includes(l.slug) ? Object.keys(careTypeDisplayNames).map((t) => url(`/${t}/massachusetts/${l.slug}-ma`)) : []),
        ...["non-medical-transportation", "concierge-services"].flatMap((s) => [
          url(`/${s}/massachusetts`),
          ...SERVICE_CITIES.map((c) => url(`/${s}/massachusetts/${c}`)),
        ]),
        ...locations.map((l) => url(`/locations/${l.slug}`, l.updatedAt)),
        ...articles.map((a) => url(`/articles/${a.slug}`, a.updatedAt)),
        ...facilities.filter(isFacilityIndexable).map((f) => url(`/facility/${f.slug}`, f.lastEnrichedAt || f.updatedAt)),
        ...podcasts.map((p) => url(`/podcasts/${p.slug}`, p.publishedAt || p.createdAt)),
        ...videos.filter((v) => v.slug).map((v) => url(`/videos/${v.slug}`, v.publishedAt || v.createdAt)),
        ...caregivers.map((c) => url(`/caregivers/${c.id}`)),
      ];

      res.type("application/xml").send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</urlset>\n`,
      );
    } catch (error) {
      console.error("Error generating sitemap:", error);
      res.status(500).send("Error generating sitemap");
    }
  });
}
