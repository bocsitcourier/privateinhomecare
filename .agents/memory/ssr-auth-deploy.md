---
name: SSR, admin auth and live deploy constraints
description: Non-obvious decisions and live-server facts behind server-rendered SEO pages, admin sign-in and deploys
---
- `/senior-care/:city` returns 200 but canonicals to `/locations/:slug`. **Why:** avoid duplicate content with already-indexed URLs.
- The live server reads env from the systemd EnvironmentFile under /etc, not the app's .env. As of 2026-12-22 it had no email or Google OAuth variables.
- Geo-blocking was off on live (2026-12-22), and its free IP lookup over HTTPS returns "fail", so it allows everyone even when on.
- Live deploys go by SSH (`scripts/do-deploy.sh`). The push-triggered GitHub Actions PM2 deploy was disabled on 2026-12-22 at the user's request. **Why:** it ran concurrently and wiped node_modules.
- The GitHub daily DB backup was auto-disabled for inactivity and its server dumps were empty (20 bytes). Take and verify a pg_dump before any deploy that migrates.
- Live facility descriptions are mostly under 50 chars while the dev DB's are long: the earlier rewrite never reached live. Dev data does not predict live SEO counts.
- Browser testing was switched off for the session on 2026-12-22.
- The live DB was built from an older schema and lagged `shared/schema.ts`; compare columns and tables before trusting a feature works live. Dev had the same gaps, so dev-vs-live comparison does not reveal them.
- Live server: apt has unmet dependencies (do not purge packages casually); podcast WAVs are most of the disk and exist only there.
- Workspace secrets do not reach the live server; copy them into its systemd env file and restart. The workspace GOOGLE_CALLBACK_URL was malformed on 2026-12-22.
- Packages added in Replit write `package-firewall.replit.internal` URLs into package-lock.json; the live server cannot resolve them, and a failed `npm ci` leaves node_modules wiped. Rewrite to registry.npmjs.org before deploying.
- The 1 GB live server runs out of memory on `npm ci` without extra swap; the deploy script adds it temporarily.
- Email is Gmail SMTP as of 2026-12-22 (earlier Resend notes are obsolete).
