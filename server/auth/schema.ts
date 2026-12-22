import fs from "fs/promises";
import path from "path";
import { sql } from "drizzle-orm";
import { db } from "../db";

// Applied at startup so code that reads users.email never runs against an older database.
export async function applyAuthMigration(): Promise<void> {
  const file = path.join(process.cwd(), "migrations", "0003_admin_email_password_reset.sql");
  for (const statement of (await fs.readFile(file, "utf-8")).split("--> statement-breakpoint")) {
    await db.execute(sql.raw(statement));
  }
}
