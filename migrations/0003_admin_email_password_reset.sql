-- Additive and idempotent: safe to run repeatedly. The server applies it at startup.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (lower(email));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
