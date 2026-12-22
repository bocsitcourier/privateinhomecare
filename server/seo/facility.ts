import { CARE_FACILITY_TYPE, stripTracking } from "@shared/seo";
import { isFacilityIndexable } from "@shared/facility-seo";
import { storage } from "../storage";
import { publishedFacilities } from "./data";
import { absoluteUrl, esc, link, list, paragraphs, truncate } from "./html";
import type { SeoPage } from "./pages";

export const FACILITY_TYPES: Record<string, string> = {
  "nursing-home": "Nursing Homes",
  "assisted-living": "Assisted Living",
  "memory-care": "Memory Care",
  "independent-living": "Independent Living",
  "continuing-care": "Continuing Care",
  hospice: "Hospice Care",
  hospital: "Hospitals",
};

/** Same selection as client/src/components/NearbyFacilities.tsx. */
export async function nearbyFacilities(city: string, careType?: string): Promise<string> {
  const type = careType ? CARE_FACILITY_TYPE[careType] : undefined;
  const found = (await publishedFacilities()).filter(
    (f) => f.city.toLowerCase() === city.toLowerCase() && isFacilityIndexable(f) && (!type || f.facilityType === type),
  );
  if (!found.length) return "";
  return `<h2>Senior care facilities in ${esc(city)}, MA</h2>${list(found.map((f) => link(`/facility/${f.slug}`, f.name)))}`;
}

export async function facilityPage(slug: string, path: string): Promise<SeoPage | null> {
  const f = await storage.getFacilityBySlug(slug);
  if (!f || f.status !== "published") return null;
  const faqs = (await storage.listFacilityFaqs(f.id)).filter((q) => q.isActive === "yes");
  const typeLabel = FACILITY_TYPES[f.facilityType] ?? "Senior Care";
  const address = [f.address.includes(f.city) ? f.address : `${f.address}, ${f.city}, ${f.state} ${f.zipCode ?? ""}`].join("").trim();
  const website = f.website ? stripTracking(f.website) : "";
  const services = f.services ?? [];

  return {
    title: f.metaTitle || `${f.name} | ${typeLabel} in ${f.city}, MA`,
    description: f.metaDescription || truncate(f.description || `${f.name}, ${typeLabel} in ${f.city}, Massachusetts.`),
    canonicalPath: path,
    noindex: !isFacilityIndexable(f),
    image: f.heroImageUrl,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "LocalBusiness",
        name: f.name,
        url: absoluteUrl(path),
        address: {
          "@type": "PostalAddress",
          streetAddress: f.address.split(",")[0].trim(),
          addressLocality: f.city,
          addressRegion: f.state,
          postalCode: f.zipCode ?? undefined,
          addressCountry: "US",
        },
        telephone: f.phone ?? undefined,
        image: f.heroImageUrl ? absoluteUrl(f.heroImageUrl) : undefined,
        sameAs: website || undefined,
        geo: f.latitude && f.longitude ? { "@type": "GeoCoordinates", latitude: f.latitude, longitude: f.longitude } : undefined,
      },
      {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [["Home", "/"], ["Facilities", "/facilities"], [f.name, path]].map(([name, to], i) => ({
          "@type": "ListItem", position: i + 1, name, item: absoluteUrl(to),
        })),
      },
      ...(faqs.length
        ? [{
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faqs.map((q) => ({ "@type": "Question", name: q.question, acceptedAnswer: { "@type": "Answer", text: q.answer } })),
          }]
        : []),
    ],
    body:
      `<h1>${esc(f.name)}</h1><p>${esc(typeLabel)} — ${esc(address)}</p>` +
      (f.heroImageUrl ? `<img src="${esc(f.heroImageUrl)}" alt="${esc(`${f.name} in ${f.city}, Massachusetts`)}" width="800">` : "") +
      (f.isClosed === "yes" ? `<p><strong>This facility is permanently closed.</strong></p>` : "") +
      (f.phone ? `<p>Phone: ${link(`tel:${f.phone}`, f.phone)}</p>` : "") +
      (website ? `<p>${link(website, "Website")}</p>` : "") +
      (f.overallRating && f.reviewCount ? `<p>Google rating: ${esc(f.overallRating)} out of 5 (${f.reviewCount} reviews)</p>` : "") +
      paragraphs(f.description) +
      (services.length ? `<h2>Services</h2>${list(services.map(esc))}` : "") +
      (faqs.length
        ? `<h2>Frequently asked questions</h2>${faqs.map((q) => `<h3>${esc(q.question)}</h3><p>${esc(q.answer)}</p>`).join("")}`
        : "") +
      `<p>${link(`/facilities/${f.facilityType}`, `More ${typeLabel.toLowerCase()}`)}</p>`,
  };
}
