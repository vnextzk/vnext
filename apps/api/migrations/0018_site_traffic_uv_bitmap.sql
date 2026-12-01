ALTER TABLE site_traffic ADD COLUMN uv INTEGER NOT NULL DEFAULT 0;
ALTER TABLE site_traffic ADD COLUMN uv_bitmap TEXT NOT NULL DEFAULT '';

UPDATE site_traffic
SET uv = CAST(json_extract(uv_ips, '$.uv') AS INTEGER)
WHERE json_valid(uv_ips)
  AND json_type(uv_ips, '$.uv') = 'integer'
  AND CAST(json_extract(uv_ips, '$.uv') AS INTEGER) > 0;
