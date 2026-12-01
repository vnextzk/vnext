CREATE TABLE `redeem_code_uses` (
	`id` text PRIMARY KEY NOT NULL,
	`redeem_code_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_redeem_uses_code` ON `redeem_code_uses` (`redeem_code_id`);--> statement-breakpoint
CREATE INDEX `idx_redeem_uses_user` ON `redeem_code_uses` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_redeem_uses_code_user` ON `redeem_code_uses` (`redeem_code_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `redeem_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`plan` text NOT NULL,
	`duration_days` integer NOT NULL,
	`max_uses` integer NOT NULL,
	`used_count` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`expires_at` integer,
	`created_by_admin_user_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_redeem_codes_code` ON `redeem_codes` (`code`);--> statement-breakpoint
CREATE INDEX `idx_redeem_codes_status` ON `redeem_codes` (`status`);--> statement-breakpoint
CREATE INDEX `idx_redeem_codes_expires_at` ON `redeem_codes` (`expires_at`);
