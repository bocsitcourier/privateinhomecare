// Re-runs Google Places for listings that carry another business's record. Run on the server:
//   node scripts/rematch-listings.cjs slugs.txt            (shows what would change)
//   node scripts/rematch-listings.cjs slugs.txt --apply    (changes it; old values are saved to /root/rematch-*.json)
// Only listings whose name Google confirms (in the listed town, or plainly filed under the wrong town) are changed. Nothing is deleted or unpublished.
const fs = require("fs");
const crypto = require("crypto");
const { Client } = require("pg");
const { findMatch, findRelocated, townName, PLACE_FIELDS } = require("../shared/places-match.cjs");

const APPLY = process.argv.includes("--apply");
const KEY = process.env.GOOGLE_PLACES_API_KEY;

async function search(textQuery) {
  const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": PLACE_FIELDS.map((f) => `places.${f}`).join(",") },
    body: JSON.stringify({ textQuery, maxResultCount: 10, locationBias: { rectangle: { low: { latitude: 41.2, longitude: -73.5 }, high: { latitude: 42.9, longitude: -69.9 } } } }),
  });
  if (!r.ok) throw new Error(`Places search failed (${r.status}) for ${textQuery}`);
  return (await r.json()).places || [];
}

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
  const listFile = process.argv[2];
  const slugs = fs.readFileSync(listFile, "utf8").split(/\s+/).filter(Boolean);
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const towns = (await q("select name from ma_locations union select city from facilities")).map((r) => r.name);
  const all = await q("select * from facilities where status='published'");
  const flagged = new Set(slugs);
  // Google records already held by listings that were not flagged.
  const taken = new Map(all.filter((f) => !flagged.has(f.slug) && f.google_place_id).map((f) => [f.google_place_id, f.slug]));

  const plan = [];
  for (const f of all.filter((x) => flagged.has(x.slug)).sort((a, b) => a.slug.length - b.slug.length)) {
    const places = await search(`${f.name}, ${f.city}, MA`);
    let place = findMatch(f, places, towns);
    const moved = place ? null : findRelocated(f, places, towns);
    place = place || moved;
    if (!place) plan.push({ f, result: "NOMATCH", top: places[0] });
    else if (taken.has(place.id)) plan.push({ f, result: "DUPLICATE", of: taken.get(place.id), place });
    else {
      taken.set(place.id, f.slug);
      plan.push({ f, result: moved ? "WRONGTOWN" : f.google_place_id === place.id ? "CONFIRMED" : "CORRECT", place });
    }
  }

  const summary = {};
  for (const x of plan) {
    summary[x.result] = (summary[x.result] || 0) + 1;
    console.log([x.result, x.f.slug, x.f.name, x.f.city, (x.place || x.top)?.displayName?.text, (x.place || x.top)?.formattedAddress, x.of].filter(Boolean).join(" | "));
  }
  console.log(summary);

  if (APPLY) {
    const changes = [];
    await db.query("begin");
    for (const { f, place, result } of plan.filter((x) => ["CORRECT", "CONFIRMED", "WRONGTOWN"].includes(x.result))) {
      const next = columns(place);
      let oldTown;
      if (result === "WRONGTOWN") {
        // Leeds is a village of Northampton, which is how visitors search for it.
        next.city = townName(place.formattedAddress).replace(/^Leeds$/, "Northampton");
        next.county = (await q("select county from facilities where city=$1 and county is not null union all select county from ma_locations where name=$1 limit 1", [next.city]))[0]?.county || null;
        oldTown = new RegExp(`\\b${f.city}\\b`, "g");
        for (const k of ["description", "short_description"]) if (f[k]) next[k] = f[k].replace(oldTown, next.city);
      }
      const keys = Object.keys(next);
      const faqs = await q("select id,question,answer from facility_faqs where facility_id=$1", [f.id]);
      changes.push({ facility: f, faqs });
      await db.query(`update facilities set ${keys.map((k, i) => `${k}=$${i + 1}`).join(",")}, last_enriched_at=now() where id=$${keys.length + 1}`, [...Object.values(next), f.id]);
      for (const faq of faqs) {
        let answer = faq.answer;
        if (f.phone) answer = answer.split(f.phone).join(next.phone || "the facility's listed number");
        if (f.address) answer = answer.split(f.address).join(next.address);
        let question = faq.question;
        if (oldTown) { answer = answer.replace(oldTown, next.city); question = question.replace(oldTown, next.city); }
        if (answer !== faq.answer || question !== faq.question) await db.query("update facility_faqs set question=$1, answer=$2 where id=$3", [question, answer, faq.id]);
      }
    }
    const file = `/root/rematch-${Date.now()}.json`;
    fs.writeFileSync(file, JSON.stringify(changes), { mode: 0o600 });
    await db.query("commit");
    console.log(`Updated ${changes.length} listings. Previous values: ${file}`);
  }
  await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
