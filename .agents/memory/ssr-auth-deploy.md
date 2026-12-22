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
