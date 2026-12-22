// Decides whether a Google Places result is really the business a listing names.
const PLACE_FIELDS = ["id", "displayName", "formattedAddress", "nationalPhoneNumber", "rating", "userRatingCount", "googleMapsUri",
  "websiteUri", "businessStatus", "photos", "location", "regularOpeningHours", "accessibilityOptions", "reviews"];

const GENERIC = new Set(("a an the at of and on in by nursing home center centre rehab rehabilitation care senior living residence residences assisted " +
  "memory ccrc hospice health healthcare skilled continuing extended long term il al tcu transitional community retirement hospital " +
  "medical regional facility services service palliative support independent life wellness inc llc ma massachusetts village house " +
  "manor place commons park").split(" "));
const BOSTON = ["allston", "brighton", "charlestown", "dorchester", "east boston", "hyde park", "jamaica plain", "mattapan",
  "roslindale", "roxbury", "south boston", "west roxbury"];
const words = (s) => (s || "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const normal = (s) => words(s).join(" ");

/** The town in "street, Town, MA 01234, USA". */
const townOf = (address) => normal(address?.match(/([^,]+),\s*MA\b/)?.[1]);

function inTown(city, address) {
  const want = normal(city);
  const got = townOf(address);
  if (!got) return false;
  return got === want || (got === "boston" && BOSTON.includes(want)) || (want === "boston" && BOSTON.includes(got));
}

/** Every distinctive word of the listing name must appear in Google's name, in the listing's town. */
function isSameBusiness(listing, place, towns) {
  if (!inTown(listing.city, place.formattedAddress)) return false;
  const googleName = words(place.displayName?.text);
  if (normal(listing.name) === googleName.join(" ")) return true;
  const townWords = new Set([...towns, listing.city].flatMap(words));
  let brand = words(listing.name).filter((w) => !GENERIC.has(w) && !townWords.has(w));
  // Names made only of common words ("Park Manor") must match on all of them; "Taunton CCRC" names no business.
  if (!brand.length) brand = words(listing.name).filter((w) => ["village", "house", "manor", "place", "commons", "park"].includes(w));
  return brand.length > 0 && brand.every((w) => googleName.includes(w)) && sameKind(listing, googleName);
}

/** A shared brand word is not enough: "Merrimack Valley Housing Partnership" is not a retirement community. */
function sameKind(listing, googleName) {
  if (listing.facility_type === "hospice" || listing.facilityType === "hospice") return googleName.includes("hospice");
  const kind = words(listing.name).filter((w) => GENERIC.has(w) && !["a", "an", "the", "at", "of", "and", "on", "in", "by", "ma", "massachusetts", "inc", "llc"].includes(w));
  // A bare brand ("Atria Dracut") has no kind word to compare.
  return kind.length === 0 || kind.some((w) => googleName.includes(w));
}

/**
 * A real business filed under the wrong town: Google's name starts with the whole listing name,
 * and any town in that name is the town Google gives. "Gentiva Hospice Lowell" never qualifies elsewhere.
 */
function findRelocated(listing, places, towns) {
  const name = normal(listing.name);
  const named = towns.map(normal).filter((t) => t && ` ${name} `.includes(` ${t} `));
  return places.find((p) => {
    const address = ` ${normal(p.formattedAddress)} `;
    return townOf(p.formattedAddress) && ` ${normal(p.displayName?.text)} `.startsWith(` ${name} `)
      && named.every((t) => address.includes(` ${t} `));
  });
}
/** Town as written by Google, e.g. "Lenox". */
const townName = (address) => address?.match(/([^,]+),\s*MA\b/)?.[1].trim();

const findMatch = (listing, places, towns) => places.find((p) => isSameBusiness(listing, p, towns));

module.exports = { PLACE_FIELDS, isSameBusiness, findMatch, findRelocated, townName };
