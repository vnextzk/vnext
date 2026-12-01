-- 添加 UV 字段到 daily_project_stats 表
ALTER TABLE daily_project_stats ADD COLUMN html_uv INTEGER NOT NULL DEFAULT 0;

-- 创建官网流量统计表
CREATE TABLE IF NOT EXISTS site_traffic (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL,
  date TEXT NOT NULL,
  pv INTEGER NOT NULL DEFAULT 0,
  uv_ips TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_site_traffic_domain_date ON site_traffic(domain, date);
CREATE INDEX IF NOT EXISTS idx_site_traffic_date ON site_traffic(date);
