import type { Request, Response } from "express";
import { brandTitle, clampDescription } from "@shared/seo";
import { renderSeoPage, type SeoPage } from "./pages";
import { SITE_NAME, absoluteUrl, esc } from "./html";

// data-react-helmet lets the browser app replace these tags instead of duplicating them.
const H = 'data-react-helmet="true"';

const HUBS: [string, string][] = [
  ["/", "Home"], ["/services", "Services"], ["/consultation", "Request Care"], ["/locations", "Locations"],
  ["/facilities", "Facilities"], ["/find-hospital", "Hospitals"], ["/caregivers", "Caregivers"], ["/careers", "Careers"],
  ["/apply", "Apply"], ["/articles", "Articles"], ["/videos", "Videos"], ["/podcasts", "Podcasts"],
  ["/resources", "Resources"], ["/aging-resources", "Aging Resources"], ["/caregiver-resources", "Caregiver Resources"],
  ["/home-care/massachusetts", "Home Care"], ["/assisted-living/massachusetts", "Assisted Living"],
  ["/nursing-homes/massachusetts", "Nursing Homes"], ["/memory-care/massachusetts", "Memory Care"],
  ["/independent-living/massachusetts", "Independent Living"], ["/hospice-palliative-care/massachusetts", "Hospice"],
  ["/concierge-services/massachusetts", "Concierge Services"], ["/non-medical-transportation/massachusetts", "Transportation"],
  ["/refer-a-friend", "Refer a Friend"], ["/privacy-policy", "Privacy"], ["/terms-and-conditions", "Terms"],
  ["/non-solicitation-policy", "Non-Solicitation Policy"],
];

function applyPage(template: string, raw: SeoPage): string {
  const page = { ...raw, title: brandTitle(raw.title), description: clampDescription(raw.description) };
  const robots = page.noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
  const url = absoluteUrl(page.canonicalPath === "/" ? "" : page.canonicalPath);
  const image = absoluteUrl(page.image || "/og-default.jpg");
  const meta = (attr: "name" | "property", key: string, value: string) => `<meta ${attr}="${key}" content="${esc(value)}" ${H}>`;

  const head = [
    `<title ${H}>${esc(page.title)}</title>`,
    meta("name", "description", page.description),
    meta("name", "robots", robots),
    meta("name", "googlebot", robots),
    meta("name", "bingbot", robots),
    `<link rel="canonical" href="${esc(url)}" ${H}>`,
    meta("property", "og:title", page.title),
    meta("property", "og:description", page.description),
    meta("property", "og:url", url),
    meta("property", "og:type", page.ogType || "website"),
    meta("property", "og:image", image),
    meta("property", "og:site_name", SITE_NAME),
    meta("property", "og:locale", "en_US"),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", page.title),
    meta("name", "twitter:description", page.description),
    meta("name", "twitter:image", image),
    ...(page.jsonLd ?? []).map(
      (schema) => `<script type="application/ld+json" ${H}>${JSON.stringify(schema).replace(/</g, "\\u003c")}</script>`,
    ),
  ].join("\n    ");

  // Plain links to every hub, so no section is reachable only through JavaScript.
  const nav = `<nav>${HUBS.map(([href, label]) => `<a href="${href}">${label}</a>`).join(" ")}</nav>`;

  return template
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
    .replace(/<meta\s+(?:name="(?:description|robots|googlebot|bingbot|twitter:[^"]*)"|property="og:[^"]*")[^>]*>\s*/gi, "")
    .replace(/<link\s+rel="canonical"[^>]*>\s*/i, "")
    .replace("</head>", () => `    ${head}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root"><main class="container mx-auto px-4 py-8">${nav}${page.body}</main></div>`);
}

const PRIVATE_PATHS = [
  "/admin", "/forgot-password", "/reset-password", "/application-thank-you", "/intake", "/non-solicitation-agreement",
  "/initial-assessment", "/caregiver-log", "/hipaa-acknowledgment", "/system-requirements",
];

/** Sends the app's HTML with per-page SEO tags and content. Used in development and production. */
export async function sendPage(req: Request, res: Response, template: string): Promise<void> {
  const path = req.originalUrl.split("?")[0];
  let html = template;
  let status = 200;

  if (PRIVATE_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    if (path === "/reset-password") {
      // The reset link carries a secret: no third-party scripts may see this page's URL.
      res.setHeader("Referrer-Policy", "no-referrer");
      html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (s) =>
        /googletagmanager|gtag\(/.test(s) ? "" : s,
      ).replace(/<noscript><iframe[\s\S]*?<\/noscript>/i, "");
    }
  } else {
    try {
      const page = await renderSeoPage(decodeURIComponent(path));
      if (page?.redirect) return res.redirect(301, page.redirect);
      if (page) {
        status = page.status ?? 200;
        html = applyPage(html, page);
      }
    } catch (error) {
      // 503 tells crawlers to retry; browsers still load the app.
      console.error("[SEO] Failed to render", path, error);
      status = 503;
    }
  }

  res.status(status).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }).end(html);
}
