// Replaces listings that carried another business's Google record. Run on the server, from the app folder:
//   node scripts/replace-listings.cjs unpublish.txt providers.json            (shows what would change)
//   node scripts/replace-listings.cjs unpublish.txt providers.json --apply
// unpublish.txt holds slugs to move to "draft" (nothing is deleted). providers.json is a list of
// { "placeId", "type" } for real providers to add; each listing is built only from its own Google record.
const fs = require("fs");
const crypto = require("crypto");
const { Client } = require("pg");
const { PLACE_FIELDS, townName } = require("../shared/places-match.cjs");

const APPLY = process.argv.includes("--apply");
const KEY = process.env.GOOGLE_PLACES_API_KEY;
const PHRASE = {
  "nursing-home": "a nursing home", "assisted-living": "an assisted living community", "memory-care": "a memory care community",
  "independent-living": "an independent living community", hospice: "a hospice provider", hospital: "a hospital",
};
// Villages are filed under the town or city visitors search for.
const VILLAGES = { "North Chelmsford": "Chelmsford", "South Weymouth": "Weymouth" };

async function details(placeId) {
  const r = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, { headers: { "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": PLACE_FIELDS.join(",") } });
  if (!r.ok) throw new Error(`Places lookup failed (${r.status}) for ${placeId}`);
  return r.json();
}
const slugify = (s) => s.toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const cleanUrl = (value) => {
  if (!value) return null;
  const url = new URL(value);
  [...url.searchParams.keys()].filter((k) => /^(utm_|mc_cid$|mc_eid$|fbclid$|gclid$)/i.test(k)).forEach((k) => url.searchParams.delete(k));
  return url.toString();
};
const photo = (p) => `/api/proxy/facility-photo?name=${encodeURIComponent(p.name)}&w=1200`;

function columns(p) {
  const address = p.formattedAddress;
  const phone = p.nationalPhoneNumber || null;
  const rating = p.rating ? String(p.rating) : null;
  const photos = (p.photos || []).slice(0, 10).map(photo);
  const reviews = (p.reviews || []).filter((r) => r.rating && r.text?.text).map((r) => ({
    authorName: r.authorAttribution?.displayName || "Anonymous",
    authorPhotoUrl: r.authorAttribution?.photoUri,
    rating: r.rating,
    text: r.text.text,
    publishTime: r.publishTime || new Date().toISOString(),
    relativeTime: r.relativePublishTimeDescription || "",
  }));
  return {
    address,
    zip_code: address.match(/\bMA (\d{5})\b/)?.[1] || null,
    phone,
    website: cleanUrl(p.websiteUri),
    overall_rating: rating,
    review_count: p.userRatingCount || 0,
    google_maps_url: p.googleMapsUri || null,
    google_place_id: p.id,
    business_status: p.businessStatus || null,
    is_closed: p.businessStatus === "CLOSED_PERMANENTLY" ? "yes" : "no",
    latitude: p.location?.latitude ? String(p.location.latitude) : null,
    longitude: p.location?.longitude ? String(p.location.longitude) : null,
    opening_hours: p.regularOpeningHours ? JSON.stringify({ weekdayDescriptions: p.regularOpeningHours.weekdayDescriptions, openNow: p.regularOpeningHours.openNow }) : null,
    accessibility_options: p.accessibilityOptions ? JSON.stringify(p.accessibilityOptions) : null,
    google_reviews: JSON.stringify(reviews),
    hero_image_url: photos[0] || null,
    gallery_images: JSON.stringify(photos.slice(1)),
    data_hash: crypto.createHash("md5").update(JSON.stringify({ addr: address || "", ph: phone || "", rat: rating || "" })).digest("hex"),
  };
}

(async () => {
  const [unpublishFile, providersFile] = process.argv.slice(2);
  const slugs = fs.readFileSync(unpublishFile, "utf8").split(/\s+/).filter(Boolean);
  const providers = JSON.parse(fs.readFileSync(providersFile, "utf8"));
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const q = async (sql, args) => (await db.query(sql, args)).rows;

  const retiring = await q("select id,slug,status from facilities where slug = any($1) and status='published'", [slugs]);
  const additions = [];
  for (const { placeId, type, county: given } of providers) {
    if (!PHRASE[type]) throw new Error(`Unknown facility type ${type}`);
    if ((await q("select 1 from facilities where google_place_id=$1 and slug <> all($2)", [placeId, slugs])).length) continue;
    const place = await details(placeId);
    const name = place.displayName.text.split("|")[0].replace(/,? Inc\.?$/, "").trim();
    const town = townName(place.formattedAddress);
    const city = VILLAGES[town] || town;
    let slug = slugify(name);
    if (!slug.includes(slugify(city))) slug += `-${slugify(city)}`;
    if ((await q("select 1 from facilities where slug=$1", [slug])).length) throw new Error(`Slug already used: ${slug}`);
    const county = given || (await q("select county from facilities where city=$1 and county is not null union all select county from ma_locations where name=$1 limit 1", [city]))[0]?.county || null;
    const street = place.formattedAddress.split(",")[0];
    const where = type === "hospice" ? `based at ${street} in ${town}` : `at ${street} in ${town}`;
    const description = `${name} is ${PHRASE[type]} ${where}, Massachusetts. Contact the provider to ask about services, availability and costs.`;
    additions.push({ name, slug, facility_type: type, city, county, state: "MA", description, short_description: description,
      status: "published", data_source: "google_places", ...columns(place) });
  }

  console.log(`Unpublish ${retiring.length} listings; add ${additions.length}:`);
  for (const a of additions) console.log([a.slug, a.facility_type, a.city, a.county, a.phone, a.overall_rating, a.business_status].join(" | "));

  if (APPLY) {
    const file = `/root/replace-listings-${Date.now()}.json`;
    await db.query("begin");
    await db.query("update facilities set status='draft' where id = any($1)", [retiring.map((r) => r.id)]);
    const added = [];
    for (const row of additions) {
      const keys = Object.keys(row);
      added.push((await q(`insert into facilities (${keys.join(",")}, published_at, last_enriched_at) values (${keys.map((_, i) => `$${i + 1}`).join(",")}, now(), now()) returning id`, Object.values(row)))[0].id);
    }
    // Articles keep the words of any link to a hidden listing.
    const hidden = new Set(retiring.map((r) => r.slug));
    const articles = [];
    for (const a of await q("select id,body from articles where body like '%/facility/%'")) {
      const body = a.body.replace(/<a\b[^>]*href="[^"]*\/facility\/([a-z0-9-]+)\/?"[^>]*>([\s\S]*?)<\/a>/gi, (m, slug, text) => (hidden.has(slug) ? text : m));
      if (body !== a.body) { articles.push(a); await db.query("update articles set body=$1 where id=$2", [body, a.id]); }
    }
    fs.writeFileSync(file, JSON.stringify({ unpublished: retiring, added, articles }), { mode: 0o600 });
    await db.query("commit");
    console.log(`Applied. ${articles.length} articles edited. Previous values: ${file}`);
  }
  await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
