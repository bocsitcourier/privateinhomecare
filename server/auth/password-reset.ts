import crypto from "crypto";
import type { Express, RequestHandler } from "express";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { passwordResetTokens, users } from "@shared/schema";
import { db } from "../db";
import { sendEmail } from "../email-utils";
import { destroyUserSessions } from "./sessions";

const TTL_MS = 30 * 60 * 1000;
const SENT_MESSAGE = "If that email belongs to an admin account, a reset link has been sent.";

export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** Creates a single-use token and voids earlier ones. Only the hash is stored. */
export async function createResetToken(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString("hex");
  await db.transaction(async (tx) => {
    await tx.update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));
    await tx.insert(passwordResetTokens).values({
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + TTL_MS),
    });
  });
  return token;
}

async function sendResetLink(email: string) {
  if (!process.env.RESEND_API_KEY || !process.env.FROM_EMAIL) {
    // Never fall back to printing the link: it is a password-equivalent secret.
    console.warn("[PASSWORD-RESET] Email is not configured (set RESEND_API_KEY and FROM_EMAIL). No reset email was sent.");
    return;
  }
  const [admin] = await db.select().from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
  if (!admin?.email) return;

  const token = await createResetToken(admin.id);
  const base = (process.env.APP_URL || "https://privateinhomecaregiver.com").replace(/\/$/, "");
  // The token sits after "#", so browsers never send it to any server or log.
  const url = `${base}/reset-password#token=${token}`;
  const result = await sendEmail({
    to: admin.email,
    subject: "Reset your admin password",
    html: `<p>A password reset was requested for your admin account.</p>
<p><a href="${url}">Choose a new password</a></p>
<p>This link works once and expires in 30 minutes. If you did not request it, ignore this email.</p>`,
  });
  if (!result.success) console.error("[PASSWORD-RESET] Email provider rejected the message:", result.error);
}

export function registerPasswordReset(
  app: Express,
  options: { forgotLimiter: RequestHandler; resetLimiter: RequestHandler; hashPassword: (p: string) => Promise<string> },
) {
  app.post("/api/auth/forgot-password", options.forgotLimiter, (req, res) => {
    const parsed = z.string().trim().toLowerCase().email().max(254).safeParse(req.body?.email);
    if (!parsed.success) return res.status(400).json({ error: "Enter a valid email address" });
    // Reply before looking anything up, so neither content nor timing reveals whether the account exists.
    res.json({ message: SENT_MESSAGE });
    sendResetLink(parsed.data).catch((error) => console.error("[PASSWORD-RESET] Request failed:", error.message));
  });

  app.post("/api/auth/reset-password", options.resetLimiter, async (req, res) => {
    const parsed = z
      .object({
        token: z.string().regex(/^[a-f0-9]{64}$/),
        // Trimmed like the login form; 72 bytes is the most bcrypt reads.
        password: z.string().trim().min(8, "Password must be at least 8 characters").max(72, "Password is too long"),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      const issue = parsed.error.errors[0];
      return res.status(400).json({ error: issue.path[0] === "password" ? issue.message : "This reset link is invalid or has expired" });
    }

    try {
      const passwordHash = await options.hashPassword(parsed.data.password);
      const userId = await db.transaction(async (tx) => {
        // Claiming the token and checking it happen in one statement, so it cannot be used twice.
        const [claimed] = await tx.update(passwordResetTokens)
          .set({ usedAt: new Date() })
          .where(and(
            eq(passwordResetTokens.tokenHash, hashToken(parsed.data.token)),
            isNull(passwordResetTokens.usedAt),
            gt(passwordResetTokens.expiresAt, new Date()),
          ))
          .returning();
        if (!claimed) return null;
        await tx.update(users)
          .set({ password: passwordHash, passwordUpdatedAt: new Date() })
          .where(eq(users.id, claimed.userId));
        return claimed.userId;
      });
      if (!userId) return res.status(400).json({ error: "This reset link is invalid or has expired" });

      await destroyUserSessions(req, userId);
      res.json({ success: true });
    } catch (error) {
      console.error("[PASSWORD-RESET] Reset failed:", (error as Error).message);
      res.status(500).json({ error: "Could not reset the password. Please try again." });
    }
  });
}
