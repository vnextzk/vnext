CREATE TABLE `cli_device_authorizations` (
	`id` text PRIMARY KEY NOT NULL,
	`device_code` text NOT NULL,
	`user_code` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`client_name` text,
	`approved_by_user_id` text,
	`expires_at` integer NOT NULL,
	`approved_at` integer,
	`last_polled_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_cli_device_auth_device_code` ON `cli_device_authorizations` (`device_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_cli_device_auth_user_code` ON `cli_device_authorizations` (`user_code`);--> statement-breakpoint
CREATE INDEX `idx_cli_device_auth_status_expires` ON `cli_device_authorizations` (`status`,`expires_at`);
