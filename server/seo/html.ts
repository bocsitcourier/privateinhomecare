export const BASE_URL = "https://privateinhomecaregiver.com";
export const SITE_NAME = "Private InHome CareGiver";

export const esc = (v: unknown): string =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const absoluteUrl = (u: string) => (/^https?:\/\//.test(u) ? u : `${BASE_URL}${u.startsWith("/") ? "" : "/"}${u}`);

export const link = (href: string, text: unknown) => `<a href="${esc(href)}">${esc(text)}</a>`;

export const list = (items: string[]) => (items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "");

export const paragraphs = (text?: string | null) =>
  (text ?? "")
    .split(/\n+/)
    .filter((p) => p.trim())
    .map((p) => `<p>${esc(p.trim())}</p>`)
    .join("");

export const truncate = (text: string | null | undefined, max = 160) => {
  const clean = (text ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};
