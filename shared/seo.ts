// Title, description and link rules shared by the server-rendered tags and the browser app.
export const BRAND = "Private InHome CareGiver";
const TITLE_MAX = 60;
const DESCRIPTION_MAX = 160;

/** Appends the brand only when the result still fits in a search result. */
export function brandTitle(title: string): string {
  const base = title.replace(/(\s*[|—–-]\s*(Private ?In-?Home ?Care ?Giver)\s*)+$/i, "").trim() || BRAND;
  if (/private ?in-?home ?care ?giver/i.test(base)) return base;
  const branded = `${base} | ${BRAND}`;
  return branded.length <= TITLE_MAX ? branded : base;
}

export function clampDescription(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= DESCRIPTION_MAX) return clean;
  const cut = clean.slice(0, DESCRIPTION_MAX - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "")}…`;
}

export function stripTracking(url: string): string {
  try {
    const u = new URL(url);
    for (const key of Array.from(u.searchParams.keys())) {
      if (/^(utm_|mc_cid$|mc_eid$|fbclid$|gclid$)/i.test(key)) u.searchParams.delete(key);
    }
    return u.toString();
  } catch {
    return url;
  }
}

export const BUSINESS_PHONE = "+1-617-686-0595";

/** The business's real office address. Cities we serve belong in areaServed, never here. */
export const BUSINESS_ADDRESS = {
  "@type": "PostalAddress",
  streetAddress: "3 Cabot Place, Ste. 10A",
  addressLocality: "Stoughton",
  addressRegion: "MA",
  postalCode: "02072",
  addressCountry: "US",
};

/** Cities with their own concierge and transportation pages. */
export const SERVICE_CITIES = [
  "boston", "cambridge", "worcester", "newton", "brookline", "quincy", "somerville", "springfield", "lowell", "brockton",
  "new-bedford", "fall-river", "lynn", "framingham", "waltham", "medford", "malden", "weymouth", "plymouth", "lexington",
  "wellesley", "needham", "natick", "hingham",
];

/** Care types that correspond to a kind of facility in the directory. */
export const CARE_FACILITY_TYPE: Record<string, string> = {
  "nursing-homes": "nursing-home",
  "assisted-living": "assisted-living",
  "memory-care": "memory-care",
  "independent-living": "independent-living",
  "hospice-palliative-care": "hospice",
};
