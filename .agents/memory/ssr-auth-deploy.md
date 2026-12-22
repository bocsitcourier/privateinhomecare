---
name: SSR, admin auth and live deploy constraints
description: Non-obvious decisions and live-server facts behind server-rendered SEO pages and admin sign-in
---
- `/senior-care/:city` returns 200 but canonicals to `/locations/:slug`. **Why:** avoid duplicate content with already-indexed URLs.
- The live server reads env from the systemd EnvironmentFile under /etc, not the app's .env. As of 2026-12-22 it had no email or Google OAuth variables, so no notification or reset email is sent.
- Geo-blocking was off on live (2026-12-22), and its free IP lookup over HTTPS returns "fail", so it allows everyone even when on.
- Browser testing was switched off for the session on 2026-12-22; UI behavior was checked with jsdom and screenshots.
