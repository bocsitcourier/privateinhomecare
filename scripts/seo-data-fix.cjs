// One-off cleanup of live content found by the SEO audit. Run on the server, from the app folder:
//   node scripts/seo-data-fix.cjs            (shows what would change)
//   node scripts/seo-data-fix.cjs --apply    (changes it; old values are saved to /root/seo-data-fix-*.json)
//   add --duplicates to also unpublish listings that carry another business's Google record
// Nothing is deleted: listings are only moved to "draft". Ratings are not touched.
const fs = require("fs");
const { Client } = require("pg");

const APPLY = process.argv.includes("--apply");
const DUPLICATES = process.argv.includes("--duplicates");
// Real community name that Google now lists under its operator's name.
const KEEP = new Set(["ashland-farm-north-andover"]);
const KEY = process.env.GOOGLE_PLACES_API_KEY;

const GENERIC = new Set(("a an the at of and on in nursing home center centre rehab rehabilitation care senior living residence residences assisted " +
  "memory ccrc hospice health healthcare skilled continuing extended long term il al tcu transitional community retirement hospital " +
  "medical regional facility services service palliative support independent life wellness inc llc ma massachusetts").split(" "));
const words = (s) => (s || "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const squash = (s) => words(s).join("");

async function place(id, mask) {
  const r = await fetch(`https://places.googleapis.com/v1/places/${id}`, { headers: { "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": mask } });
  if (!r.ok) throw new Error(`Places lookup failed (${r.status}) for ${id}`);
  return r.json();
}

/** Listings sharing one Google record: which of them clearly describe a different place? */
function mismatches(records, google, towns) {
  const gName = google.displayName?.text || "";
  const gText = ` ${words(`${gName} ${google.formattedAddress || ""}`).join(" ")} `;
  const townsIn = (name) => towns.filter((t) => ` ${words(name).join(" ")} `.includes(` ${t} `));
  const townWords = new Set(towns.flatMap((t) => t.split(" ")));
  const brand = (name) => words(name).filter((w) => !GENERIC.has(w) && !townWords.has(w));
  const gBrand = brand(gName);
  const shares = (name) => brand(name).some((w) => squash(gName).includes(w));

  const judged = records.map((r) => {
    const named = townsIn(r.name);
    const exact = squash(r.name) === squash(gName);
    const otherTown = !exact && named.length > 0 && !named.some((t) => gText.includes(` ${t} `));
    const otherBrand = !exact && gBrand.length > 0 && !shares(r.name);
    return { r, exact, otherTown, otherBrand, matches: exact || (!otherTown && !otherBrand) };
  });
  const hasMatch = judged.some((j) => j.matches);
  const out = [];
  for (const j of judged) {
    const isHospital = j.r.facility_type === "hospital" || /hospital|medical center|health alliance/i.test(j.r.name);
    if (j.otherTown) out.push([j.r, `name is for another town than "${gName}"`]);
    else if (j.otherBrand && !isHospital && (hasMatch || brand(j.r.name).length === 0)) out.push([j.r, `different business: the Google listing is "${gName}"`]);
  }
  // Two records with the same name for the same Google listing are one place listed twice.
  const seen = new Map();
  const inTown = (r) => ((google.formattedAddress || "").includes(r.city) ? 0 : 1);
  for (const r of [...records].sort((a, b) => inTown(a) - inTown(b) || a.slug.length - b.slug.length)) {
    if (out.some(([x]) => x.id === r.id)) continue;
    const key = squash(r.name);
    if (seen.has(key)) out.push([r, `duplicate of ${seen.get(key)}`]);
    else seen.set(key, r.slug);
  }
  return out;
}

function faqAnswer(question, answer, name, phone) {
  const call = phone ? `call ${phone}` : `contact ${name} directly`;
  if (/^Yes! We welcome prospective residents/.test(answer)) {
    return `To ask about a tour of ${name}, ${call}. During a visit you can see the building, meet staff and ask about care programs.`;
  }
  if (/^You can reach .* by calling/.test(answer)) {
    return phone
      ? `You can reach ${name} at ${phone} to ask about services, tours and care needs.`
      : `Contact ${name} directly to ask about services, tours and care needs.`;
  }
  if (/^The admission process at .* begins with an initial assessment by our/.test(answer)) {
    return `Admission to ${name} typically starts with an assessment of medical needs, followed by a care plan and a review of insurance coverage. To ask about its process, ${call}.`;
  }
  return answer
    .replace(/We serve seniors and families/g, `${name} serves seniors and families`)
    .replace(/(please )?call our main phone number/gi, (m, please) => `${/^C/.test(m) ? "C" : ""}${(please || "") + call}`.replace(/^Ccall/, "Call").replace(/^Ccontact/, "Contact"))
    .replace(/our main phone number/gi, phone || "the facility's phone number");
}

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const q = async (sql, args) => (await db.query(sql, args)).rows;
  const changes = []; // [table, id, column, before, after, note]
  const set = (table, row, column, after, note) => {
    if (row[column] !== after) changes.push([table, row.id, column, row[column], after, note]);
  };

  const facilities = await q("select id,slug,name,address,city,phone,website,status,facility_type,google_place_id,hero_image_url from facilities where status='published'");
  const towns = [...new Set([...(await q("select name from ma_locations")).map((r) => r.name), ...facilities.map((f) => f.city)].map((n) => words(n).join(" ")))].filter(Boolean);
  const unpublished = new Set();
  const unpublish = (f, note) => { if (!unpublished.has(f.id)) { unpublished.add(f.id); set("facilities", f, "status", "draft", `${f.slug}: ${note}`); } };

  for (const f of facilities) if (!/\bMA\b|Massachusetts/i.test(f.address)) unpublish(f, `not in Massachusetts (${f.address})`);

  const groups = {};
  for (const f of facilities) if (f.google_place_id && !unpublished.has(f.id)) (groups[f.google_place_id] ??= []).push(f);
  for (const [id, records] of Object.entries(groups)) {
    if (records.length < 2) continue;
    const google = await place(id, "displayName,formattedAddress");
    for (const [f, why] of mismatches(records, google, towns)) {
      if (KEEP.has(f.slug)) continue;
      if (DUPLICATES) unpublish(f, why);
      else console.log("REVIEW", JSON.stringify([f.slug, f.name, f.city, google.displayName?.text, google.formattedAddress, why]));
    }
  }

  for (const f of facilities) {
    if (f.website) {
      try {
        const url = new URL(f.website);
        const tracked = [...url.searchParams.keys()].filter((k) => /^(utm_|mc_cid$|mc_eid$|fbclid$|gclid$)/i.test(k));
        if (tracked.length) { tracked.forEach((k) => url.searchParams.delete(k)); set("facilities", f, "website", url.toString(), f.slug); }
      } catch { console.log("unreadable website, left as is:", f.slug); }
    }
    // Fill gaps only from this facility's own Google record.
    if ((!f.phone || !f.website) && f.google_place_id && groups[f.google_place_id]?.length === 1) {
      const g = await place(f.google_place_id, "displayName,nationalPhoneNumber,websiteUri");
      if (!f.phone && g.nationalPhoneNumber) { set("facilities", f, "phone", g.nationalPhoneNumber, f.slug); f.newPhone = g.nationalPhoneNumber; }
      if (!f.website && g.websiteUri) {
        const url = new URL(g.websiteUri);
        [...url.searchParams.keys()].filter((k) => /^(utm_|fbclid$|gclid$)/i.test(k)).forEach((k) => url.searchParams.delete(k));
        set("facilities", f, "website", url.toString(), f.slug);
      }
    }
    if (f.hero_image_url?.startsWith("/api/proxy/")) {
      const r = await fetch(`http://127.0.0.1:5000${f.hero_image_url}`);
      if (!r.ok) set("facilities", f, "hero_image_url", null, `${f.slug}: photo returns ${r.status}`);
    }
  }

  const byId = new Map((await q("select id,name,phone from facilities")).map((f) => [f.id, f]));
  const newPhones = new Map(facilities.filter((f) => f.newPhone).map((f) => [f.id, f.newPhone]));
  const faqs = await q(`select id,facility_id,question,answer from facility_faqs where answer ilike '%our main phone number%'
    or answer like 'Yes! We welcome prospective residents%' or answer like '%by our clinical team%' or answer like 'You can reach %by calling%'`);
  for (const faq of faqs) {
    const f = byId.get(faq.facility_id);
    if (f) set("facility_faqs", faq, "answer", faqAnswer(faq.question, faq.answer, f.name, newPhones.get(f.id) || f.phone), f.name);
  }

  const articles = await q("select id,slug,body,status from articles");
  const live = new Set(articles.filter((a) => a.status === "published").map((a) => a.slug));
  for (const a of articles) {
    const body = (a.body || "")
      .replace(/href="\/contact"/g, 'href="/consultation"')
      // A link to an article that does not exist keeps its words and loses the link.
      .replace(/<a\b[^>]*href="(?:https:\/\/(?:www\.)?privateinhomecaregiver\.com)?\/articles\/([a-z0-9-]+)\/?"[^>]*>([\s\S]*?)<\/a>/gi,
        (m, slug, text) => (live.has(slug) ? m : text));
    set("articles", a, "body", body, a.slug);
  }

  for (const job of await q("select id,title,description,status from jobs where status='published' and description ilike '%created by automated test%'")) {
    set("jobs", job, "status", "draft", `test job "${job.title}"`);
  }

  const summary = {};
  for (const [t, , c] of changes) summary[`${t}.${c}`] = (summary[`${t}.${c}`] || 0) + 1;
  console.log(summary);
  for (const [t, , c, before, after, note] of changes) {
    if (c === "status") console.log("UNPUBLISH", note);
    else if (c === "phone" || c === "hero_image_url") console.log(c.toUpperCase(), note, after);
  }
  for (const column of ["answer", "website"]) {
    for (const x of changes.filter((x) => x[2] === column).filter((_, i) => i % 300 === 0).slice(0, 6)) console.log("SAMPLE", x[3], "=>", x[4]);
  }

  if (APPLY) {
    const file = `/root/seo-data-fix-${Date.now()}.json`;
    fs.writeFileSync(file, JSON.stringify(changes), { mode: 0o600 });
    await db.query("begin");
    for (const [table, id, column, , after] of changes) await db.query(`update ${table} set ${column}=$1 where id=$2`, [after, id]);
    await db.query("commit");
    console.log(`Applied ${changes.length} changes. Previous values: ${file}`);
  } else console.log(`Dry run: ${changes.length} changes. Use --apply to make them.`);
  await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
