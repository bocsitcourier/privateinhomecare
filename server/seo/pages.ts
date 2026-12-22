import DOMPurify from "isomorphic-dompurify";
import { careTypeDisplayNames } from "@shared/schema";
import { storage } from "../storage";
import { isFacilityIndexable } from "@shared/facility-seo";
import { BUSINESS_ADDRESS, BUSINESS_PHONE, SERVICE_CITIES } from "@shared/seo";
import { FACILITY_TYPES, facilityPage, nearbyFacilities } from "./facility";
import { caregiverPage, quizPage, videoIndex, videoPage } from "./media";
import { staticPage } from "./static";
import { SERVICE_CONTENT } from "../../client/src/constants/serviceContent";
import { activeLocations, publishedArticles, publishedFacilities, publishedPodcasts } from "./data";
import { careCityPage, isCareType } from "./care-pages";
import { BASE_URL, SITE_NAME, absoluteUrl, esc, link, list, paragraphs, truncate } from "./html";

export interface SeoPage {
  status?: number;
  redirect?: string;
  title: string;
  description: string;
  canonicalPath: string;
  noindex?: boolean;
  ogType?: string;
  image?: string | null;
  jsonLd?: object[];
  body: string;
}

const organization = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: SITE_NAME,
  url: BASE_URL,
  logo: `${BASE_URL}/logo.png`,
  telephone: BUSINESS_PHONE,
  email: "info@privateinhomecaregiver.com",
  address: BUSINESS_ADDRESS,
};

const breadcrumbs = (...items: [string, string][]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [["Home", "/"] as [string, string], ...items].map(([name, path], i) => ({
    "@type": "ListItem",
    position: i + 1,
    name,
    item: absoluteUrl(path),
  })),
});

const itemList = (items: { name: string; path: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "ItemList",
  numberOfItems: items.length,
  itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, url: absoluteUrl(it.path) })),
});

// Title and description set in the admin "SEO & Meta" screen win, as they do in the browser.
async function withPageMeta(slug: string, page: SeoPage): Promise<SeoPage> {
  const meta = await storage.getPageMeta(slug);
  return { ...page, title: meta?.title || page.title, description: meta?.description || page.description };
}

function notFound(path: string): SeoPage {
  return {
    status: 404,
    noindex: true,
    title: `Page not found | ${SITE_NAME}`,
    description: "This page does not exist.",
    canonicalPath: path,
    body: `<h1>Page not found</h1><p>${link("/", "Return to the home page")}</p>`,
  };
}

const serviceContentData = Object.values(SERVICE_CONTENT);

const serviceLinks = () =>
  list(serviceContentData.map((s) => `${link(`/${s.key}/massachusetts`, s.title)} — ${esc(s.tagline)}`));

async function home(): Promise<SeoPage> {
  const [locations, articles, facilities] = await Promise.all([activeLocations(), publishedArticles(), publishedFacilities()]);
  const open = facilities.filter((x) => x.isClosed !== "yes" && x.businessStatus !== "CLOSED_PERMANENTLY").length;
  return withPageMeta("home", {
    title: `Massachusetts Private Pay In-Home Senior Care | ${SITE_NAME}`,
    description:
      "Premium private pay in-home care for seniors across Massachusetts. Personal care, companionship, homemaking and dementia care from trusted caregivers.",
    canonicalPath: "/",
    jsonLd: [organization],
    body:
      `<h1>Compassionate In-Home Care for Your Family</h1>` +
      `<p>Private pay in-home care for seniors across Massachusetts.</p>` +
      `<p>${link("/consultation", "Request a care consultation")}</p>` +
      `<p>${link("/facilities", `Browse ${open} senior care facilities`)} across Massachusetts.</p>` +
      `<h2>Our services</h2>${serviceLinks()}` +
      `<h2>Communities we serve</h2>${list(locations.map((l) => link(`/locations/${l.slug}`, `${l.name}, MA`)))}` +
      `<h2>Latest articles</h2>${list(articles.slice(0, 12).map((a) => link(`/articles/${a.slug}`, a.title)))}`,
  });
}

async function services(): Promise<SeoPage> {
  return withPageMeta("services", {
    title: "Private Pay Senior Care Services | Personal Care, Dementia Care | Massachusetts",
    description:
      "Private pay in-home senior care services in Massachusetts: personal care, companionship, homemaking, and specialized dementia care.",
    canonicalPath: "/services",
    jsonLd: [
      breadcrumbs(["Services", "/services"]),
      itemList(serviceContentData.map((s) => ({ name: s.title, path: `/${s.key}/massachusetts` }))),
    ],
    body:
      `<h1>Compassionate Home Care Services</h1>` +
      serviceContentData
        .map((s) => `<section><h2>${link(`/${s.key}/massachusetts`, s.title)}</h2><p>${esc(s.heroDescription)}</p></section>`)
        .join(""),
  });
}

async function articleIndex(): Promise<SeoPage> {
  const articles = await publishedArticles();
  return withPageMeta("articles", {
    title: `Articles & Resources | ${SITE_NAME}`,
    description: "Articles about in-home care, caregiver tips, and resources for Massachusetts senior families.",
    canonicalPath: "/articles",
    jsonLd: [
      breadcrumbs(["Articles & Resources", "/articles"]),
      itemList(articles.map((a) => ({ name: a.title, path: `/articles/${a.slug}` }))),
    ],
    body:
      `<h1>Articles &amp; Resources</h1>` +
      list(articles.map((a) => `${link(`/articles/${a.slug}`, a.title)}<p>${esc(truncate(a.excerpt, 200))}</p>`)),
  });
}

async function article(slug: string): Promise<SeoPage> {
  const path = `/articles/${slug}`;
  const a = await storage.getArticleBySlug(slug);
  if (!a || a.status !== "published") return notFound(path);
  // Stored bodies may carry their own <h1>; the page keeps exactly one.
  const content = DOMPurify.sanitize(a.body).replace(/<(\/?)h1(\s|>)/gi, "<$1h2$2");
  const description = a.metaDescription || truncate(a.excerpt || a.body);
  return {
    title: `${a.metaTitle || a.title} | ${SITE_NAME}`,
    description,
    canonicalPath: path,
    ogType: "article",
    image: a.heroImageUrl,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: a.title,
        description,
        datePublished: a.publishedAt ?? a.createdAt,
        dateModified: a.updatedAt,
        mainEntityOfPage: absoluteUrl(path),
        publisher: organization,
        ...(a.heroImageUrl ? { image: absoluteUrl(a.heroImageUrl) } : {}),
      },
      breadcrumbs(["Articles", "/articles"], [a.title, path]),
    ],
    body: `<article><h1>${esc(a.title)}</h1>${content}</article><p>${link("/articles", "All articles")}</p>`,
  };
}

async function facilityIndex(type?: string): Promise<SeoPage> {
  const all = (await publishedFacilities()).filter(isFacilityIndexable);
  const facilities = type ? all.filter((f) => f.facilityType === type) : all;
  const path = type ? `/facilities/${type}` : "/facilities";
  const label = type ? FACILITY_TYPES[type] : "Senior Care Facilities";
  return {
    title: `${label} in Massachusetts | ${SITE_NAME}`,
    description: `Browse ${facilities.length} ${label.toLowerCase()} across Massachusetts with addresses, phone numbers and services.`,
    canonicalPath: path,
    jsonLd: [
      breadcrumbs(["Facilities", "/facilities"], ...(type ? [[label, path] as [string, string]] : [])),
      itemList(facilities.map((f) => ({ name: f.name, path: `/facility/${f.slug}` }))),
    ],
    body:
      `<h1>${esc(label)} in Massachusetts</h1><p>${facilities.length} facilities found</p>` +
      list(Object.entries(FACILITY_TYPES).map(([k, v]) => link(`/facilities/${k}`, v))) +
      list(facilities.map((f) => `${link(`/facility/${f.slug}`, f.name)} — ${esc(f.city)}, ${esc(f.state)}`)),
  };
}

// /senior-care/boston-ma and /senior-care/boston show the "boston" location.
// /locations/:slug stays the canonical address so search engines see one copy.
async function location(slug: string, requestPath: string): Promise<SeoPage> {
  const loc =
    (await storage.getMaLocationBySlug(slug)) ?? (await storage.getMaLocationBySlug(slug.replace(/-ma$/, "")));
  if (!loc || loc.isActive !== "yes") return notFound(requestPath);
  const nearby = await nearbyFacilities(loc.name);
  const path = `/locations/${loc.slug}`;
  return withPageMeta(`city-${loc.slug}`, {
    title: `${loc.name} In-Home Care Services | Private Pay Senior Care | ${SITE_NAME}`,
    description: `Private pay in-home care for seniors in ${loc.name}, Massachusetts. Personal care, companionship, homemaking, and dementia care.`,
    canonicalPath: path,
    image: loc.heroImageUrl,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "Service",
        name: `In-home senior care in ${loc.name}, MA`,
        provider: organization,
        areaServed: { "@type": "City", name: loc.name, containedInPlace: { "@type": "State", name: "Massachusetts" } },
        url: absoluteUrl(path),
      },
      breadcrumbs(["Locations", "/locations"], [loc.name, path]),
    ],
    body:
      `<h1>In-Home Senior Care in ${esc(loc.name)}, MA</h1>` +
      `<p>Serving ${esc(loc.name)} and ${esc(loc.county)} County.</p>` +
      paragraphs(loc.description) +
      nearby +
      `<h2>Care types in ${esc(loc.name)}</h2>${list(Object.entries(careTypeDisplayNames).map(([k, v]) => link(`/${k}/massachusetts/${loc.slug}-ma`, `${v} in ${loc.name}`)))}` +
      `<h2>Care services</h2>${serviceLinks()}` +
      `<p>${link("/consultation", "Request a care consultation")}</p>`,
  });
}

async function locationIndex(): Promise<SeoPage> {
  const locations = await activeLocations();
  return {
    title: `Massachusetts Communities We Serve | ${SITE_NAME}`,
    description: "In-home senior care in cities and towns across Massachusetts.",
    canonicalPath: "/locations",
    body: `<h1>Massachusetts Communities We Serve</h1>${list(locations.map((l) => link(`/locations/${l.slug}`, `${l.name}, MA`)))}`,
  };
}

async function podcastIndex(): Promise<SeoPage> {
  const podcasts = await publishedPodcasts();
  return withPageMeta("podcasts", {
    title: `Care Podcasts | ${SITE_NAME}`,
    description: "Caregiver stories, expert interviews, health topics and caregiving tips for Massachusetts families.",
    canonicalPath: "/podcasts",
    noindex: !podcasts.length,
    jsonLd: [
      breadcrumbs(["Podcasts", "/podcasts"]),
      itemList(podcasts.map((p) => ({ name: p.title, path: `/podcasts/${p.slug}` }))),
    ],
    body:
      `<h1>Care Podcasts</h1>` +
      list(podcasts.map((p) => `${link(`/podcasts/${p.slug}`, p.title)}<p>${esc(truncate(p.description, 200))}</p>`)),
  });
}

async function podcast(slug: string): Promise<SeoPage> {
  const path = `/podcasts/${slug}`;
  const p = await storage.getPodcastBySlug(slug);
  if (!p || p.status !== "published") return notFound(path);
  const description = p.metaDescription || truncate(p.description || p.title);
  return {
    title: `${p.metaTitle || p.title} | Care Podcasts | ${SITE_NAME}`,
    description,
    canonicalPath: path,
    image: p.thumbnailUrl,
    jsonLd: [
      {
        "@context": "https://schema.org", "@type": "PodcastEpisode", name: p.title, description, url: absoluteUrl(path),
        datePublished: p.publishedAt ?? p.createdAt,
      },
      breadcrumbs(["Podcasts", "/podcasts"], [p.title, path]),
    ],
    body:
      `<h1>${esc(p.title)}</h1>${paragraphs(p.description)}${paragraphs(p.showNotes)}${paragraphs(p.transcript)}` +
      `<p>${link("/podcasts", "All podcasts")}</p>`,
  };
}

// Screens that are deliberately not server-rendered (forms reached by invitation, sign-in, directory alias).
const CLIENT_ONLY = new Set([
  "/application-thank-you", "/directory", "/intake", "/non-solicitation-agreement", "/initial-assessment",
  "/caregiver-log", "/hipaa-acknowledgment", "/system-requirements",
]);

/** Returns server-rendered content for a public path, null for client-only screens, or a 404 page. */
export async function renderSeoPage(pathname: string): Promise<SeoPage | null> {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (CLIENT_ONLY.has(path)) return null;
  return (await findPage(path)) ?? notFound(path);
}

async function findPage(path: string): Promise<SeoPage | null> {
  const fixed = await staticPage(path);
  if (fixed) return withPageMeta(path.slice(1).replace(/\//g, "-"), fixed);

  const [first, second, ...rest] = path.slice(1).split("/");
  if (rest.length) {
    if (rest.length > 1 || second !== "massachusetts") return null;
    if (first === "concierge-services" || first === "non-medical-transportation") {
      // /city-ma is an alternative spelling of /city.
      const city = rest[0].replace(/-ma$/, "");
      if (!SERVICE_CITIES.includes(city)) return null;
      return staticPage(`/${first}/massachusetts/${city}`);
    }
    return isCareType(first) ? careCityPage(first, rest[0], path) : null;
  }

  if (!second) {
    switch (first) {
      case "": return home();
      case "services": return services();
      case "articles": return articleIndex();
      case "facilities": return facilityIndex();
      case "locations": return locationIndex();
      case "podcasts": return podcastIndex();
      case "videos": return videoIndex();
      default: return null;
    }
  }

  switch (first) {
    case "articles": return article(second);
    case "facility": return facilityPage(second, path);
    case "facilities": {
      if (second in FACILITY_TYPES) return facilityIndex(second);
      const f = await storage.getFacilityBySlug(second);
      return f?.status === "published" ? { ...notFound(path), redirect: `/facility/${f.slug}` } : null;
    }
    case "senior-care":
    case "locations": return location(second, path);
    case "podcasts": return podcast(second);
    case "videos": return videoPage(second, path);
    case "caregivers": return caregiverPage(second, path);
    case "quiz": return quizPage(second, path);
    default: return null;
  }
}
