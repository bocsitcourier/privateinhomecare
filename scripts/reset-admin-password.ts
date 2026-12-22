/**
 * Securely reset (or create) the admin user's password in PostgreSQL.
 *
 * Usage:
 *   Interactive (recommended — hides typed password):
 *     npx tsx scripts/reset-admin-password.ts
 *
 *   Against the production Neon database provided by Replit Secrets:
 *     npx tsx scripts/reset-admin-password.ts --neon
 */

import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { users } from "../shared/schema";
import { hashPassword } from "../server/auth-utils";

const ADMIN_USERNAME = process.env.ADMIN_USERNAME?.trim() || "admin";
const MIN_PASSWORD_LENGTH = 8;

function resolveDatabaseTarget(): { url: string; source: string } {
  const useNeon = process.argv.includes("--neon");
  const target = useNeon
    ? { url: process.env.NEON_DATABASE_URL, source: "NEON_DATABASE_URL" }
    : process.env.TARGET_DB_URL
      ? { url: process.env.TARGET_DB_URL, source: "TARGET_DB_URL" }
      : process.env.PROD_DB_URL
        ? { url: process.env.PROD_DB_URL, source: "PROD_DB_URL" }
        : { url: process.env.DATABASE_URL, source: "DATABASE_URL" };

  if (!target.url) {
    console.error(
      useNeon
        ? "Error: NEON_DATABASE_URL is not set."
        : "Error: DATABASE_URL is not set. Pass DATABASE_URL=\"postgres://...\" or use --neon."
    );
    process.exit(1);
  }
  return { url: target.url, source: target.source };
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    if (!stdin.isTTY) {
      reject(new Error("Run this command in an interactive terminal so the password is not echoed."));
      return;
    }

    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let value = "";
    const onData = (char: string) => {
      if (char === "\u0003") {
        // Ctrl+C
        stdout.write("\n");
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        reject(new Error("Cancelled"));
        return;
      }
      if (char === "\r" || char === "\n") {
        stdout.write("\n");
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        resolve(value.trim());
        return;
      }
      if (char === "\u007f" || char === "\b") {
        if (value.length > 0) {
          value = value.slice(0, -1);
          stdout.write("\b \b");
        }
        return;
      }
      value += char;
      stdout.write("*");
    };

    stdin.on("data", onData);
  });
}

function promptConfirmation(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return Promise.reject(new Error("Run this command in an interactive terminal."));
  }

  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let value = "";
    const onData = (char: string) => {
      if (char === "\u0003") {
        process.stdout.write("\n");
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        resolve("");
        return;
      }
      if (char === "\r" || char === "\n") {
        process.stdout.write("\n");
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        resolve(value.trim());
        return;
      }
      value += char;
      process.stdout.write(char);
    };

    stdin.on("data", onData);
  });
}

async function getNewPassword(): Promise<string> {
  const first = await promptHidden("Enter new admin password (min 8 chars): ");
  if (first.length < MIN_PASSWORD_LENGTH) {
    console.error(`Error: Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    process.exit(1);
  }

  const second = await promptHidden("Confirm new admin password: ");
  if (first !== second) {
    console.error("Error: Passwords do not match.");
    process.exit(1);
  }

  return first;
}

async function main() {
  const target = resolveDatabaseTarget();
  console.log(`Target database setting: ${target.source}`);
  console.log(`Admin account to update: "${ADMIN_USERNAME}"`);
  const confirmation = await promptConfirmation(
    `Type RESET to update this account's password: `
  );
  if (confirmation !== "RESET") {
    console.log("Password reset cancelled.");
    return;
  }

  const newPassword = await getNewPassword();

  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    console.error(`Error: Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: target.url,
    ssl: target.url.includes("localhost") || target.url.includes("127.0.0.1")
      ? false
      : { rejectUnauthorized: false },
    max: 1,
    connectionTimeoutMillis: 10000,
  });

  try {
    const db = drizzle(pool);
    const hashedPassword = await hashPassword(newPassword);

    const existing = await db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(eq(users.username, ADMIN_USERNAME))
      .limit(1);

    if (existing.length === 0) {
      throw new Error(
        `Admin user "${ADMIN_USERNAME}" does not exist in the selected database; no changes were made.`
      );
    }

    await db
      .update(users)
      .set({
        password: hashedPassword,
        passwordUpdatedAt: new Date(),
      })
      .where(eq(users.id, existing[0].id));

    console.log(`✓ Updated password for admin user "${ADMIN_USERNAME}".`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Failed to reset admin password:", err.message || err);
  process.exit(1);
});
