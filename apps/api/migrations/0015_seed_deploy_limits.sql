INSERT INTO `system_settings` (`key`, `value_json`, `description`, `updated_at`)
VALUES (
  'deploy.limits',
  '{"unpacked_max_bytes":104857600,"max_file_count":500,"max_single_file_bytes":52428800}',
  'Static deployment artifact validation limits. Managed by admin console.',
  unixepoch('subsec') * 1000
)
ON CONFLICT(`key`) DO UPDATE SET
  `description` = excluded.`description`,
  `updated_at` = excluded.`updated_at`;

INSERT INTO `system_settings` (`key`, `value_json`, `description`, `updated_at`)
VALUES (
  'system.maintenance',
  '{"enabled":false,"retry_after_seconds":300}',
  'Platform maintenance mode settings.',
  unixepoch('subsec') * 1000
)
ON CONFLICT(`key`) DO UPDATE SET
  `description` = excluded.`description`,
  `updated_at` = excluded.`updated_at`;

INSERT INTO `system_settings` (`key`, `value_json`, `description`, `updated_at`)
VALUES (
  'system.rate_limits',
  '{"register_per_minute":5,"login_per_minute":10,"email_code_per_minute":5,"email_code_per_day":5,"email_code_validity_minutes":5,"deploy_per_minute":10,"order_payment_timeout_minutes":15}',
  'Runtime rate limit and timeout settings.',
  unixepoch('subsec') * 1000
)
ON CONFLICT(`key`) DO UPDATE SET
  `description` = excluded.`description`,
  `updated_at` = excluded.`updated_at`;

INSERT INTO `system_settings` (`key`, `value_json`, `description`, `updated_at`)
VALUES (
  'system.registration',
  '{"enabled":true}',
  'User registration availability settings.',
  unixepoch('subsec') * 1000
)
ON CONFLICT(`key`) DO UPDATE SET
  `description` = excluded.`description`,
  `updated_at` = excluded.`updated_at`;
