CREATE TABLE `pending_registrations` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`ip` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_pending_registrations_email` ON `pending_registrations` (`email`);--> statement-breakpoint
CREATE INDEX `idx_pending_registrations_username` ON `pending_registrations` (`username`);--> statement-breakpoint
CREATE INDEX `idx_pending_registrations_expires_at` ON `pending_registrations` (`expires_at`);