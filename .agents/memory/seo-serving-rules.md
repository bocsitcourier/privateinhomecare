---
name: SEO serving rules and live-server quirks
description: Why public pages go empty or 404, rating decision, live nginx filename, live data cleanup consent
---
- The API's general rate limit once made real pages show "0 facilities" / "Coming Soon". Public read endpoints need the separate higher limit.
  **Why:** one page view makes several API calls; crawlers and users share the counter. **How to apply:** add new public read endpoints to that list and to the robots.txt Allow lines.
- The live enabled nginx site is `sites-available/privateinhomecaregiver` (no `.conf`); an earlier deploy script updated an unused file for months.
- Owner said "do not remove the ratings" (December 2026), despite the audit flagging them.
- The ~146 mismatched listings were hidden with the owner's approval (December 2026) and replaced only by providers whose own website confirmed the care type. Do not republish them.
- Never accept Google's first search result for a listing; require the name and town to match, and refresh by stored place ID. **Why:** top-result enrichment caused the mismatches.
- Development and production databases differ; verify data claims against the live one.
