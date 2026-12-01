ALTER TABLE users ADD COLUMN last_active_at INTEGER;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_users_last_active ON users(last_active_at);
--> statement-breakpoint
UPDATE users
SET last_active_at = (
  SELECT MAX(value)
  FROM (
    SELECT created_at AS value FROM users AS u WHERE u.id = users.id
    UNION ALL
    SELECT token_last_used_at AS value FROM users AS u WHERE u.id = users.id
    UNION ALL
    SELECT COALESCE(sessions.last_seen_at, sessions.created_at) AS value
    FROM sessions
    WHERE sessions.user_id = users.id
  )
  WHERE value IS NOT NULL
);
