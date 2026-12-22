import { storage } from "../storage";
import { activeCaregivers, publishedVideos } from "./data";
import { SITE_NAME, absoluteUrl, esc, link, list, paragraphs, truncate } from "./html";
import type { SeoPage } from "./pages";

export async function videoIndex(): Promise<SeoPage> {
  const videos = (await publishedVideos()).filter((v) => v.slug);
  return {
    title: "Senior Care Videos",
    description: "Videos about in-home care, caregiving and senior health for Massachusetts families.",
    canonicalPath: "/videos",
    noindex: !videos.length,
    jsonLd: [{
      "@context": "https://schema.org",
      "@type": "ItemList",
      itemListElement: videos.map((v, i) => ({ "@type": "ListItem", position: i + 1, name: v.title, url: absoluteUrl(`/videos/${v.slug}`) })),
    }],
    body:
      `<h1>Senior Care Videos</h1>` +
      list(videos.map((v) => `${link(`/videos/${v.slug}`, v.title)}<p>${esc(truncate(v.description, 200))}</p>`)),
  };
}

export async function videoPage(slug: string, path: string): Promise<SeoPage | null> {
  const v = await storage.getVideoBySlug(slug);
  if (!v || v.status !== "published") return null;
  const description = v.metaDescription || truncate(v.description || v.title);
  return {
    title: v.metaTitle || v.title,
    description,
    canonicalPath: path,
    image: v.thumbnailUrl,
    // Google requires a thumbnail and upload date on video markup.
    jsonLd: v.thumbnailUrl
      ? [{
          "@context": "https://schema.org",
          "@type": "VideoObject",
          name: v.title,
          description,
          thumbnailUrl: absoluteUrl(v.thumbnailUrl),
          uploadDate: v.publishedAt ?? v.createdAt,
          contentUrl: v.videoUrl ? absoluteUrl(v.videoUrl) : undefined,
          embedUrl: v.embedUrl ?? undefined,
        }]
      : [],
    body:
      `<h1>${esc(v.title)}</h1>` +
      (v.thumbnailUrl ? `<img src="${esc(v.thumbnailUrl)}" alt="${esc(v.title)}" width="640">` : "") +
      paragraphs(v.description) + paragraphs(v.transcript) +
      `<p>${link("/videos", "All videos")}</p>`,
  };
}

export async function caregiverPage(id: string, path: string): Promise<SeoPage | null> {
  const c = (await activeCaregivers()).find((x) => x.id === id);
  if (!c) return null;
  return {
    title: `${c.name}, Caregiver in ${c.location}`,
    description: truncate(c.bio),
    canonicalPath: path,
    image: c.photoUrl,
    body: `<h1>${esc(c.name)}</h1><p>${esc(c.location)}</p>${paragraphs(c.bio)}<p>${link("/caregivers", "All caregivers")}</p>`,
  };
}

export async function quizPage(slug: string, path: string): Promise<SeoPage | null> {
  const q = await storage.getQuizBySlug(slug);
  if (!q || q.status !== "published") return null;
  return {
    title: `${q.title} | ${SITE_NAME}`,
    description: truncate(q.description || q.title),
    canonicalPath: path,
    noindex: true,
    body: `<h1>${esc(q.title)}</h1>${paragraphs(q.description)}`,
  };
}
