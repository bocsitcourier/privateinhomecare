import { activeCaregivers } from "./data";
import { storage } from "../storage";
import { esc, link, list, paragraphs } from "./html";
import type { SeoPage } from "./pages";
// Written by scripts/snapshot-static-pages.cjs.
import snapshot from "./static-pages.json";

const pages = snapshot as Record<string, { title: string; description: string; jsonLd: object[]; body: string }>;

async function openJobs(): Promise<string> {
  const jobs = await storage.listJobs("published");
  if (!jobs.length) return "";
  return `<h2>Available positions</h2>${list(jobs.map((j) => `<h3>${esc(j.title)}</h3>${paragraphs(j.description)}`))}`;
}

/** Content for a page whose text lives in the browser app, or null if there is none. */
export async function staticPage(path: string): Promise<SeoPage | null> {
  const page = Object.hasOwn(pages, path) ? pages[path] : null;
  if (!page) return null;
  let { body } = page;
  let noindex = false;
  if (path === "/careers" || path === "/apply") body += await openJobs();
  if (path === "/caregivers") {
    const caregivers = await activeCaregivers();
    noindex = !caregivers.length;
    if (caregivers.length) body = body.replace(/<p>No caregivers found[^<]*<\/p>/, "");
    body += list(caregivers.map((c) => link(`/caregivers/${c.id}`, c.name)));
  }
  return { title: page.title, description: page.description, jsonLd: page.jsonLd, canonicalPath: path, noindex, body };
}
