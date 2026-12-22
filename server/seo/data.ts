import { storage } from "../storage";

// Short cache so crawler bursts do not reload hundreds of rows per request.
// New or edited records appear within TTL_MS.
const TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: Promise<any> }>();

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}

export const publishedArticles = () => cached("articles", () => storage.listArticles("published"));
export const publishedFacilities = () => cached("facilities", () => storage.listFacilities({ status: "published" }));
export const publishedPodcasts = () => cached("podcasts", () => storage.listPodcasts("published"));
export const publishedVideos = () => cached("videos", () => storage.listVideos("published"));
export const activeLocations = () => cached("locations", () => storage.listMaLocations({ isActive: "yes" }));
export const activeCaregivers = () => cached("caregivers", () => storage.listCaregivers({ status: "active" }));
