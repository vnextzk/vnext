CREATE TABLE `payment_channels` (
  `id` text PRIMARY KEY NOT NULL,
  `provider` text NOT NULL,
  `name` text NOT NULL,
  `enabled` integer DEFAULT false NOT NULL,
  `is_default` integer DEFAULT false NOT NULL,
  `pay_currency` text NOT NULL,
  `supported_methods_json` text NOT NULL,
  `config_json` text NOT NULL,
  `sort_order` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_payment_channels_provider` ON `payment_channels` (`provider`);
--> statement-breakpoint
CREATE INDEX `idx_payment_channels_enabled_sort` ON `payment_channels` (`enabled`,`sort_order`);
--> statement-breakpoint
ALTER TABLE `orders` ADD `base_amount_cents` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD `base_currency` text DEFAULT 'USD' NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD `pay_amount_cents` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD `pay_currency` text DEFAULT 'USD' NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` ADD `exchange_rate` text DEFAULT '1' NOT NULL;
--> statement-breakpoint
UPDATE `orders`
SET
  `base_amount_cents` = CASE WHEN `base_amount_cents` = 0 THEN `amount_cents` ELSE `base_amount_cents` END,
  `base_currency` = CASE WHEN `base_currency` = 'USD' THEN `currency` ELSE `base_currency` END,
  `pay_amount_cents` = CASE WHEN `pay_amount_cents` = 0 THEN `amount_cents` ELSE `pay_amount_cents` END,
  `pay_currency` = CASE WHEN `pay_currency` = 'USD' THEN `currency` ELSE `pay_currency` END;
--> statement-breakpoint
INSERT INTO `payment_channels` (
  `id`,
  `provider`,
  `name`,
  `enabled`,
  `is_default`,
  `pay_currency`,
  `supported_methods_json`,
  `config_json`,
  `sort_order`,
  `created_at`,
  `updated_at`
)
VALUES
  (
    'pch_creem',
    'creem',
    'Creem',
    false,
    true,
    'USD',
    '["checkout"]',
    '{"environment":"test","api_key":"","product_id":"","success_path":"/account/billing?payment=success","cancel_path":"/account/billing?payment=cancelled","webhook_secret":""}',
    10,
    unixepoch('subsec') * 1000,
    unixepoch('subsec') * 1000
  ),
  (
    'pch_zpay',
    'zpay',
    'ZPAY',
    false,
    false,
    'CNY',
    '["alipay"]',
    '{"api_url":"https://zpayz.cn/mapi.php","pid":"","key":"","usd_cny_rate":6}',
    20,
    unixepoch('subsec') * 1000,
    unixepoch('subsec') * 1000
  )
ON CONFLICT(`provider`) DO NOTHING;
