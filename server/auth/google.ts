import crypto from "crypto";
import type { Express, RequestHandler } from "express";
import { sql } from "drizzle-orm";
import { users } from "@shared/schema";
import { db } from "../db";
import { signIn } from "./sessions";

declare module "express-session" {
  interface SessionData {
    oauth?: { state: string; verifier: string; createdAt: number };
  }
}

const STATE_TTL_MS = 10 * 60 * 1000;

// All three must be present, otherwise Google sign-in stays off.
function config() {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, GOOGLE_CALLBACK_URL: redirectUri } = process.env;
  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

const random = () => crypto.randomBytes(32).toString("base64url");

export function registerGoogleAuth(app: Express, limiter: RequestHandler) {
  app.get("/api/auth/providers", (_req, res) => res.json({ google: !!config() }));

  app.get("/api/auth/google", limiter, (req, res) => {
    const cfg = config();
    if (!cfg) return res.status(503).json({ error: "Google sign-in is not configured" });

    const state = random();
    const verifier = random();
    req.session.oauth = { state, verifier, createdAt: Date.now() };
    req.session.save((error) => {
      if (error) {
        console.error("[OAUTH] Could not save state", error);
        return res.redirect("/admin?authError=failed");
      }
      const params = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: cfg.redirectUri,
        response_type: "code",
        scope: "openid email",
        state,
        code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
        prompt: "select_account",
      });
      res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
    });
  });

  app.get("/api/auth/google/callback", limiter, async (req, res) => {
    const cfg = config();
    if (!cfg) return res.status(503).json({ error: "Google sign-in is not configured" });

    const expected = req.session.oauth;
    delete req.session.oauth; // one attempt per state
    const { state, code } = req.query;
    if (
      !expected ||
      typeof state !== "string" ||
      state !== expected.state ||
      Date.now() - expected.createdAt > STATE_TTL_MS
    ) {
      return res.status(403).json({ error: "Invalid or expired sign-in state" });
    }
    if (typeof code !== "string") return res.redirect("/admin?authError=cancelled");

    try {
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          redirect_uri: cfg.redirectUri,
          grant_type: "authorization_code",
          code_verifier: expected.verifier,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!tokenResponse.ok) throw new Error(`token exchange returned ${tokenResponse.status}`);
      const { access_token } = (await tokenResponse.json()) as { access_token: string };

      const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${access_token}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!profileResponse.ok) throw new Error(`userinfo returned ${profileResponse.status}`);
      const profile = (await profileResponse.json()) as { email?: string; email_verified?: boolean };

      // Allowlist: only an existing admin with exactly this verified email. Accounts are never created here.
      const email = profile.email_verified === true ? profile.email?.toLowerCase() : undefined;
      const [admin] = email
        ? await db.select().from(users).where(sql`lower(${users.email}) = ${email}`).limit(1)
        : [];
      if (!admin) {
        console.warn("[OAUTH] Rejected a Google account that is not on the admin allowlist");
        return res.redirect("/admin?authError=not_allowed");
      }

      await signIn(req, admin.id);
      res.redirect("/admin");
    } catch (error) {
      console.error("[OAUTH] Sign-in failed:", (error as Error).message);
      res.redirect("/admin?authError=failed");
    }
  });
}
