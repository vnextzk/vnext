CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`out_trade_no` text NOT NULL,
	`user_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`plan` text NOT NULL,
	`duration_days` integer NOT NULL,
	`amount_cents` integer NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`provider` text DEFAULT 'zpay' NOT NULL,
	`payment_type` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`provider_order_id` text,
	`provider_trade_no` text,
	`pay_url` text,
	`pay_url2` text,
	`qr_code` text,
	`qr_image` text,
	`paid_at` integer,
	`closed_at` integer,
	`expires_at` integer NOT NULL,
	`raw_response_json` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_orders_out_trade_no` ON `orders` (`out_trade_no`);--> statement-breakpoint
CREATE INDEX `idx_orders_user_created` ON `orders` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_orders_status` ON `orders` (`status`);--> statement-breakpoint
CREATE INDEX `idx_orders_provider_trade` ON `orders` (`provider_trade_no`);--> statement-breakpoint
CREATE TABLE `payment_events` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`provider` text NOT NULL,
	`event_type` text NOT NULL,
	`provider_trade_no` text,
	`out_trade_no` text,
	`status` text NOT NULL,
	`signature_valid` integer DEFAULT false NOT NULL,
	`payload_json` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_payment_events_order_created` ON `payment_events` (`order_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_payment_events_out_trade_no` ON `payment_events` (`out_trade_no`);--> statement-breakpoint
CREATE TABLE `plan_entitlement_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`event_type` text NOT NULL,
	`source_type` text NOT NULL,
	`source_id` text NOT NULL,
	`from_plan` text NOT NULL,
	`to_plan` text NOT NULL,
	`from_plan_expires_at` integer,
	`to_plan_expires_at` integer,
	`payload_json` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_plan_entitlement_events_user_created` ON `plan_entitlement_events` (`user_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_plan_entitlement_events_source` ON `plan_entitlement_events` (`source_type`,`source_id`,`event_type`);
