CREATE TABLE IF NOT EXISTS metric_snapshots (
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  computed_at INTEGER NOT NULL,
  expires_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_metric_snapshots_scope_key
  ON metric_snapshots(scope, key);

CREATE INDEX IF NOT EXISTS idx_metric_snapshots_expires_at
  ON metric_snapshots(expires_at);

DELETE FROM system_settings
WHERE key = 'admin.console_stats.snapshot';
