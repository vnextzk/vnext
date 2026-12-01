INSERT INTO `system_settings` (`key`, `value_json`, `description`, `updated_at`)
VALUES (
  'billing.zpay',
  '{"api_url":"https://zpayz.cn/mapi.php","pid":"","key":""}',
  'ZPAY API payment configuration placeholder. Managed by the admin console.',
  unixepoch('subsec') * 1000
)
ON CONFLICT(`key`) DO UPDATE SET
  `description` = excluded.`description`,
  `updated_at` = excluded.`updated_at`;
