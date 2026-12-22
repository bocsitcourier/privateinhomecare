import type { Request } from "express";
import { sql } from "drizzle-orm";
import { db } from "../db";

/** Issues a fresh session ID and marks it signed in (prevents session fixation). */
export function signIn(req: Request, userId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((regenerateError) => {
      if (regenerateError) return reject(regenerateError);
      req.session.isAuthenticated = true;
      req.session.userId = userId;
      req.session.save((saveError) => (saveError ? reject(saveError) : resolve()));
    });
  });
}

/** Signs a user out everywhere. */
export async function destroyUserSessions(req: Request, userId: string): Promise<void> {
  const store = req.sessionStore;
  if (typeof store.all === "function") {
    // In-memory store (development).
    const sessions = await new Promise<Record<string, any>>((resolve, reject) =>
      store.all!((error, all) => (error ? reject(error) : resolve((all ?? {}) as Record<string, any>))),
    );
    await Promise.all(
      Object.entries(sessions)
        .filter(([, data]) => data?.userId === userId)
        .map(([sid]) => new Promise<void>((resolve, reject) => store.destroy(sid, (e) => (e ? reject(e) : resolve())))),
    );
    return;
  }
  // PostgreSQL store (production). The table does not exist until the first login.
  const exists: any = await db.execute(sql`SELECT to_regclass('session') AS name`);
  if (exists.rows[0]?.name) await db.execute(sql`DELETE FROM session WHERE sess->>'userId' = ${userId}`);
}
