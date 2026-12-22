// Confirms that a request claiming to be a search/AI crawler really comes from that operator,
// so verified crawlers can skip geo-blocking. A User-Agent string alone is not trusted.
import dns from "dns/promises";
import net from "net";

type Crawler = { agent: RegExp; hostSuffixes?: string[]; rangesUrl?: string };

const CRAWLERS: Crawler[] = [
  { agent: /Googlebot|Google-InspectionTool/i, hostSuffixes: [".googlebot.com", ".google.com"] },
  { agent: /bingbot/i, hostSuffixes: [".search.msn.com"] },
  { agent: /OAI-SearchBot/i, rangesUrl: "https://openai.com/searchbot.json" },
  { agent: /PerplexityBot/i, rangesUrl: "https://www.perplexity.com/perplexitybot.json" },
  { agent: /ClaudeBot/i, rangesUrl: "https://claude.com/crawling/bots.json" },
];

const DAY = 24 * 60 * 60 * 1000;
const ranges = new Map<string, { at: number; list: net.BlockList }>();
const verdicts = new Map<string, { at: number; ok: boolean }>();

async function loadRanges(url: string): Promise<net.BlockList> {
  const hit = ranges.get(url);
  if (hit && Date.now() - hit.at < DAY) return hit.list;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  const data = (await res.json()) as { prefixes: { ipv4Prefix?: string; ipv6Prefix?: string }[] };
  const list = new net.BlockList();
  for (const p of data.prefixes) {
    const cidr = p.ipv4Prefix || p.ipv6Prefix;
    if (!cidr) continue;
    const [address, bits] = cidr.split("/");
    list.addSubnet(address, Number(bits), p.ipv4Prefix ? "ipv4" : "ipv6");
  }
  ranges.set(url, { at: Date.now(), list });
  return list;
}

async function check(crawler: Crawler, ip: string): Promise<boolean> {
  const family = net.isIPv4(ip) ? "ipv4" : "ipv6";
  if (crawler.rangesUrl) return (await loadRanges(crawler.rangesUrl)).check(ip, family);
  // Reverse DNS, then forward lookup of that name must return the same address.
  for (const host of await dns.reverse(ip)) {
    if (!crawler.hostSuffixes!.some((s) => host.endsWith(s))) continue;
    const addresses = await dns.lookup(host, { all: true });
    const same = new net.BlockList();
    same.addAddress(ip, family);
    if (addresses.some((a) => same.check(a.address, a.family === 4 ? "ipv4" : "ipv6"))) return true;
  }
  return false;
}

export async function isVerifiedCrawler(userAgent: string | undefined, rawIp: string): Promise<boolean> {
  const crawler = CRAWLERS.find((c) => c.agent.test(userAgent ?? ""));
  const ip = rawIp.replace(/^::ffff:/, "");
  if (!crawler || !net.isIP(ip)) return false;

  const key = `${crawler.agent.source}|${ip}`;
  const hit = verdicts.get(key);
  if (hit && Date.now() - hit.at < DAY) return hit.ok;
  try {
    const ok = await check(crawler, ip);
    if (verdicts.size > 5000) verdicts.clear();
    verdicts.set(key, { at: Date.now(), ok });
    return ok;
  } catch (error) {
    console.warn("[GEOLOCATION] Could not verify crawler", ip, (error as Error).message);
    return false;
  }
}
