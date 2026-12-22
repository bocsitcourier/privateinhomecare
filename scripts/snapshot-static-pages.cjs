// Captures the text of pages written entirely in the browser app, so the server can send it to
// crawlers that do not run JavaScript. Re-run after editing one of these pages:
//   node scripts/snapshot-static-pages.cjs [https://privateinhomecaregiver.com]
const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const BASE = process.argv[2] || "https://privateinhomecaregiver.com";
const CHROMIUM = process.env.CHROMIUM_PATH || "chromium";
const OUT = path.join(__dirname, "../server/seo/static-pages.json");

const CITIES = fs.readFileSync(path.join(__dirname, "../shared/seo.ts"), "utf8")
  .match(/SERVICE_CITIES = \[([\s\S]*?)\]/)[1].match(/[a-z-]+/g);
const PATHS = [
  "/consultation", "/caregivers", "/careers", "/apply", "/resources", "/caregiver-resources", "/aging-resources", "/find-hospital",
  "/privacy-policy", "/terms-and-conditions", "/non-solicitation-policy", "/refer-a-friend",
  ...["home-care", "assisted-living", "nursing-homes", "memory-care", "hospice-palliative-care", "independent-living",
    "personal-care", "companionship", "homemaking", "dementia-care", "respite-care", "live-in-care", "overnight-care", "post-hospital-care",
    "concierge-services", "non-medical-transportation"].map((s) => `/${s}/massachusetts`),
  ...["concierge-services", "non-medical-transportation"].flatMap((s) => CITIES.map((c) => `/${s}/massachusetts/${c}`)),
];

const render = (url) => new Promise((resolve, reject) => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "snap-"));
  execFile(CHROMIUM, ["--headless=new", "--no-sandbox", "--disable-gpu", "--virtual-time-budget=15000", `--user-data-dir=${profile}`,
    "--host-resolver-rules=MAP *.googletagmanager.com 127.0.0.1, MAP *.google-analytics.com 127.0.0.1", "--dump-dom", url],
  { maxBuffer: 3e7, timeout: 90000 }, (error, out) => {
    fs.rmSync(profile, { recursive: true, force: true });
    error ? reject(error) : resolve(out);
  });
});

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inline(node) {
  let out = "";
  for (const child of node.childNodes) {
    if (child.nodeType === 3) out += esc(child.textContent);
    else if (child.nodeType === 1 && !/^(script|style|svg|button)$/i.test(child.tagName)) {
      const href = child.tagName === "A" ? child.getAttribute("href") : null;
      const text = inline(child);
      out += href && /^(\/(?!\/)|tel:|mailto:)/.test(href) ? `<a href="${esc(href)}">${text}</a>` : ` ${text} `;
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

// Ratings stay where the browser app puts them; the server copy does not repeat them.
const withoutRatings = (value) => Array.isArray(value)
  ? value.map(withoutRatings)
  : value && typeof value === "object"
    ? Object.fromEntries(Object.entries(value).filter(([k]) => k !== "aggregateRating" && k !== "review").map(([k, v]) => [k, withoutRatings(v)]))
    : value;

async function capture(p) {
  const doc = new JSDOM(await render(BASE + p), { virtualConsole: new VirtualConsole() }).window.document;
  const root = doc.querySelector("#root");
  const h1 = root?.querySelector("h1");
  if (!h1) throw new Error("no heading rendered");
  root.querySelectorAll("header, footer, nav, form, button, script, style, svg, [role=dialog]").forEach((e) => { if (!e.contains(h1)) e.remove(); });
  // Job openings come from the database at request time.
  for (const h2 of root.querySelectorAll("h2")) {
    if (/available positions|open positions|current openings/i.test(h2.textContent)) (h2.closest("section") || h2.parentElement).remove();
  }
  const h1Text = inline(h1);
  const blocks = [`<h1>${h1Text}</h1>`];
  const seen = new Set();
  for (const el of root.querySelectorAll("h2, h3, h4, p, li, a")) {
    if (el.parentElement.closest("h1, h2, h3, h4, p, li, a")) continue;
    const tag = el.tagName.toLowerCase();
    let text = inline(el);
    if (tag === "a") {
      const href = el.getAttribute("href") || "";
      if (!href.startsWith("/") || el.querySelector("h2, h3, p")) continue;
      text = `<a href="${esc(href)}">${text}</a>`;
    }
    if (!text || seen.has(text)) continue;
    seen.add(text);
    blocks.push(tag === "a" ? `<p>${text}</p>` : tag === "li" ? `<ul><li>${text}</li></ul>` : `<${tag}>${text}</${tag}>`);
  }
  const jsonLd = [...doc.querySelectorAll('script[type="application/ld+json"]')]
    .flatMap((s) => { try { return [JSON.parse(s.textContent)].flat(); } catch { return []; } })
    .filter((x) => x["@type"] !== "JobPosting")
    .map(withoutRatings);
  return {
    title: doc.title,
    description: [...doc.querySelectorAll('meta[name="description"]')].pop()?.getAttribute("content") || "",
    jsonLd,
    body: blocks.join("").replace(/<\/ul><ul>/g, ""),
  };
}

(async () => {
  const pages = {};
  const failed = [];
  let next = 0;
  await Promise.all([0, 1, 2].map(async () => {
    while (next < PATHS.length) {
      const p = PATHS[next++];
      try { pages[p] = await capture(p); } catch (error) { failed.push(`${p}: ${error.message}`); }
    }
  }));
  fs.writeFileSync(OUT, JSON.stringify(Object.fromEntries(PATHS.filter((p) => pages[p]).map((p) => [p, pages[p]])), null, 1));
  console.log(`captured ${Object.keys(pages).length}/${PATHS.length}`, failed);
})();
