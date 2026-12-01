CREATE TABLE IF NOT EXISTS deployment_metrics (
  deployment_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL,
  error_code TEXT,
  source_bytes INTEGER,
  file_count INTEGER,
  unpacked_bytes INTEGER,
  queued_ms INTEGER NOT NULL DEFAULT 0,
  download_ms INTEGER NOT NULL DEFAULT 0,
  validate_ms INTEGER NOT NULL DEFAULT 0,
  upload_ms INTEGER NOT NULL DEFAULT 0,
  route_sync_ms INTEGER NOT NULL DEFAULT 0,
  route_check_ms INTEGER NOT NULL DEFAULT 0,
  total_ms INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_deployment_metrics_project_created
  ON deployment_metrics(project_id, created_at);

CREATE INDEX IF NOT EXISTS idx_deployment_metrics_status_created
  ON deployment_metrics(status, created_at);
