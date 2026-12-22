import { careTypeDisplayNames, type CareType } from "@shared/schema";
import { SERVICE_CONTENT } from "../../client/src/constants/serviceContent";
import { activeLocations } from "./data";
import { nearbyFacilities } from "./facility";
import { SITE_NAME, absoluteUrl, esc, link, list } from "./html";
import type { SeoPage } from "./pages";

export const isCareType = (value: string): value is CareType => Object.hasOwn(careTypeDisplayNames, value);

/** /:careType/massachusetts/:city-ma. Returns null for an unknown city so the caller can 404. */
export async function careCityPage(careType: CareType, citySegment: string, path: string): Promise<SeoPage | null> {
  const slug = citySegment.replace(/-ma$/, "");
  const location = (await activeLocations()).find((l) => l.slug === slug);
  if (!location) return null;

  const label = careTypeDisplayNames[careType];
  const content = SERVICE_CONTENT[careType];
  const nearby = await nearbyFacilities(location.name, careType);
  const county = location.county ? `, ${location.county} County` : "";
  return {
    title: `${label} in ${location.name}, MA | ${SITE_NAME}`,
    description: `Find trusted ${label.toLowerCase()} services in ${location.name}, Massachusetts. Professional caregivers providing personalized in-home care for seniors.`,
    canonicalPath: path,
    jsonLd: [{ "@context": "https://schema.org", "@type": "Service", name: `${label} in ${location.name}, MA`, areaServed: `${location.name}, MA`, url: absoluteUrl(path) }],
    body:
      `<h1>${esc(label)} in ${esc(location.name)}, Massachusetts</h1>` +
      `<p>Professional ${esc(label.toLowerCase())} for families in ${esc(location.name)}${esc(county)}.</p>` +
      (content
        ? `<p>${esc(content.heroDescription)}</p><p>${esc(content.overview)}</p><h2>Services included</h2>${list(content.servicesIncluded.map(esc))}`
        : "") +
      nearby +
      `<p>${link(`/locations/${location.slug}`, `All care in ${location.name}`)} ${link("/consultation", "Request a consultation")}</p>`,
  };
}
