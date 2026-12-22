# SEO + GEO Gap Report: privateinhomecaregiver.com

Audit date: 2026-12-22. No code, data or server settings were changed.
Affected URLs: `seo_geo_audit_urls.csv` (same folder).

## Method and limits

- Fetched 2,244 URLs as Googlebot without running JavaScript: the 1,466 sitemap URLs, app routes, 520 care-type + city pages, 227 closed or thin facilities, and error probes. This is roughly what most AI crawlers see.
- Rendered 31 pages (one or more per template) in headless Chromium to see what Google sees after JavaScript. Rendered findings are from this sample.
- Read the live database with SELECT queries only.
- GPTBot, ClaudeBot, PerplexityBot, OAI-SearchBot and Bingbot user agents were spot-checked on 3 URLs and got the same status and size as Googlebot. Real crawler IP ranges cannot be imitated.
- Not checked: whether photos show the right facility, Search Console data, Core Web Vitals, and whether the Facebook and LinkedIn profiles exist.

## Summary

| Crawl result | Count |
|---|---:|
| 200 | 2,212 |
| 404 | 30 (26 are sitemap video pages; 4 are deliberate probes) |
| 403 | 1 (`/videos/`) |
| 410 | 1 (deliberate probe) |
| 500 | 0 |
| Response time | median 52 ms, 95th percentile 204 ms, 5 URLs over 1.5 s |

---

## P0: blocking, errors, indexing, trust

### P0-1. All video pages are dead (27 sitemap URLs)
- `/videos` returns 301 to `/videos/`, which returns **403**.
- All 26 `/videos/{slug}` sitemap URLs return **404**. Example: `/videos/private-care-massachusetts-peace-of-mind`.
- Cause: the `location /videos/` block in the nginx config serves the video files folder and captures the page addresses too.

### P0-2. Hardcoded "4.9 stars from 127 reviews" in structured data
- `client/src/components/PageSEO.tsx` adds `aggregateRating 4.9 / 127` to the business markup. Seen on 18 of the 31 rendered pages (for example `/services`).
- The home page shows 3 reviews rated 5.0, and the database has no review set that yields 127.
- Unless you can document 127 reviews, this is fabricated rating data: a Google manual-action and FTC risk.
- Separately, Google does not show review stars for a business's own reviews marked up on its own site.

### P0-3. 153 groups of facilities share one Google listing (378 records, 284 indexable)
- Example: six hospice records (Beacon Hospice Milton, Boston, Charlestown, Everett; Amedisys Norwood, Cambridge) share one listing at 529 Main St, Charlestown.
- Example: five "Brewster" records share 820 Harwich Rd.
- Some may be real shared campuses. Many look like invented city or care-type variants carrying another business's address, phone and rating. Each needs verification.

### P0-4. 11 published facilities are not in Massachusetts (6 indexable)
- Addresses are in the UK, Rhode Island, Maine, Pennsylvania, New Hampshire, Virginia and Oregon.
- Indexable: `buckley-healthcare-greenfield`, `sunrise-springfield-al`, `brookdale-salem`, `amedisys-hospice-new-bedford`, `springfield-rehabilitation`, `southborough-nursing-home` (a Surbiton, UK address).
- A further 134 records have a city that does not appear in their Massachusetts address. Some are villages inside a town; others are wrong.

### P0-5. 2,095 facility FAQ answers say "Call our main phone number" without giving a number
- 602 facilities affected; 379 of them indexable (1,328 answers). Example: `/facility/academy-manor-andover` (4 occurrences).
- The answers speak as if this company were the facility ("our clinical team", "tour our facilities").
- They are also published as FAQPage structured data.

### P0-6. 133 public pages have no server-rendered content
They return 200 with an empty shell, no H1, and the same default title and description:
- 40 concierge and transportation city pages (all in the sitemap).
- 16 statewide service and care-option pages, such as `/personal-care/massachusetts` and `/nursing-homes/massachusetts`.
- 65 `/overnight-care/massachusetts/{city}-ma` pages. After JavaScript they show the raw name "overnight-care in Boston".
- `/consultation`, `/careers`, `/apply`, `/caregivers`, `/resources`, `/caregiver-resources`, `/aging-resources`, `/find-hospital`, `/privacy-policy`, `/terms-and-conditions`, `/non-solicitation-policy`, `/refer-a-friend`.

### P0-7. Missing files and unknown addresses return 200 (soft 404)
- `/og-default.jpg` and `/logo.png` **do not exist**; both return the HTML page. Social previews that use the default image, and the Organization logo, are broken.
- `/no-such-page`, `/caregivers/does-not-exist`, `/nope.jpg` and `/llms-full.txt` also return 200.
- Unknown articles, facilities and cities correctly return 404.

---

## P1: high-impact SEO and GEO gaps

### P1-1. Thin content

| Page type | Median words, server HTML | Under 300 words |
|---|---:|---|
| Indexable facility | 62 | all 569 |
| City (`/locations/*`) | 85 | all 65 |
| Care type + city | 146 | all 520 |
| Article | 3,588 | 0 |
| Podcast | 2,364 | 0 |

- Rendered versions are fuller (Boston city page 725 words, a facility 1,190, personal care in Boston 317, including header and footer).
- AI crawlers that skip JavaScript see no facility FAQs, ratings or photos, and no city-page detail.

### P1-2. 520 care-type + city pages are missing from the sitemap
- The text differs mainly by city and county name, so Google may treat them as doorway pages.
- Add unique local content before listing them. Until then, consider keeping only the strongest cities.

### P1-3. What Google sees after JavaScript differs from the server HTML
- On `/personal-care/massachusetts/boston-ma`, the browser app **removes** the Service markup and the robots tag.
- Many client pages end up with two description tags and two robots tags.
- Home, city and facility pages carry different structured data before and after JavaScript.

### P1-4. Broken internal links (36 targets return 404)
- 22 article links, such as `/articles/paying-for-in-home-care-massachusetts-resources` (linked from 9 pages).
- 10 city links from the home page: berkshires, charlestown, chatham, marblehead, mashpee, melrose, northborough, seacoast, wellesley, westport.
- 4 video links from the home page.
- `/contact` is linked from 276 pages and redirects to `/consultation`.

### P1-5. 57 sitemap URLs have no server-rendered link pointing to them
Mostly concierge and transportation city pages, video pages and care-option pages.

### P1-6. Structured data gaps
All JSON-LD blocks in the server HTML parse correctly.

| Page | Gap |
|---|---|
| Home (server) | Organization only; no address, phone or logo |
| Business markup (rendered) | street address is just "Massachusetts", Boston 02101; footer says 3 Cabot Place, Ste. 10A, **Stoughton 02072** |
| Facility (rendered) | Google's rating republished as the page's own `aggregateRating`, against Google's review rules |
| Facility | missing `image` and `geo` in server HTML; two business blocks after JavaScript |
| Article | author is the organization only; no named writer or reviewer |
| Podcast | `PodcastEpisode` has no `datePublished` or audio reference |
| Care type + city | bare `Service` without provider; removed after JavaScript |
| Concierge, transportation, statewide, city index | none in server HTML |

### P1-7. Facts that are inconsistent or unsupported
- Hourly prices differ by page: $25–40 (home, services), $28–38 (personal care), $30–35 (home care). Careers pay is shown as $22–26 and $20–25.
- "Licensed & Insured" appears with no license number or issuing body. Confirm the claim.
- Hours are marked as 24/7 every day. Confirm this is true of the business.

### P1-8. `/llms.txt` exists but is incomplete and overstated
- Missing: phone, email, office address, city pages, concierge, transportation, podcasts, and specific key guides.
- Calls itself "the official directory" and "the authoritative source", and claims "real-time verification" and state Elder Affairs compliance. Remove what you cannot support.
- All 19 site links in it return 200.

### P1-9. Outbound links carry tracking parameters
211 facility website values contain `utm_`/`fbclid` (160 indexable), and the links keep them. Example: `/facility/benchmark-woburn-al`.

---

## P2: polish

- **Titles over 60 characters:** all 367 articles, all 367 podcasts, 150 indexable facilities, 44 city pages. 989 sitemap URLs in total. 307 pages repeat the brand name.
- **Descriptions over 160 characters:** 105 sitemap URLs (45 articles; the rest mostly the default description).
- **Duplicates:** `hebrew-rehabilitation-center-boston` and `hebrew-rehab-boston` share a title.
- **Facility images:** 25 indexable facilities fall back to the missing default image; 9 use a Google photo link that fails (7 distinct links, HTTP 400/404).
- **Alt text:** no missing alt attributes on rendered samples. No broken images among 511 image addresses found in page bodies.
- **Headings:** no page with multiple H1s.
- **Redirects:** `http://www` takes two hops.
- **Speed:** `/articles/non-medical-caregiver-options-in-greater-boston-ma` took 1.6 s again on retest.
- **Zoom:** `maximum-scale=1` blocks pinch zoom.
- **Sitemap:** quiz pages are not listed.

## What passes

- robots.txt allows all six requested bots on public pages and blocks `/admin` and private forms.
- Only `/api/admin/` is blocked, not all of `/api/`. **Keep it that way:** blocking `/api/` would stop Google rendering page content and facility photos.
- No accidental noindex. All 227 closed or thin facilities are noindexed and left out of the sitemap.
- Canonicals are self-referencing on indexable pages; `/senior-care/*` correctly points to `/locations/*`.
- Old courier-era addresses redirect or return 410.

## Status of `audit_master_report.md` items (2026-05-02) on the live site

| Item | Then | Live now | Status |
|---|---:|---:|---|
| Generic description under 50 characters | 593 | 223 | Partly fixed; the rest are noindexed |
| Template description ("Nursing home in Salem.") | 70 | 117 (2 indexable) | Mostly hidden by noindex; counting rule may differ |
| Short description, 50–149 characters | 80 | 83 | Open |
| Tracking parameters on websites | 207 | 211 | Open |
| "Our main phone number" FAQs | 56 | 2,095 | Open |
| Photo from a different facility | 79 | 0 by address check | **Not verified**: photos are now stored copies, so this check no longer proves anything |
| Closed but still published | 19 | 20 | Mitigated: noindexed, not in sitemap |
| Missing phone | 14 | 12 | Open |
| Missing website | 34 | 27 | Open |
| Invalid phone format | 1 | 2 (both UK numbers) | Open |
| City context missing from description | 116 | not re-measured | Unknown |

`replit.md` says descriptions, tracking links and placeholder FAQs were all cleaned. That is **not true of the live database**.

## Suggested order

1. Fix the video routing (P0-1) and add the two missing image files (P0-7). Both are small.
2. Remove the 4.9/127 rating and facility rating markup (P0-2).
3. Unpublish out-of-state records; review duplicate listings (P0-3, P0-4).
4. Rewrite the FAQ answers and strip tracking parameters on the live database, after a backup (P0-5, P1-9).
5. Add server rendering for the 133 empty pages and return real 404s (P0-6, P0-7).
6. Fix links, structured data, content depth and titles (P1, P2).
