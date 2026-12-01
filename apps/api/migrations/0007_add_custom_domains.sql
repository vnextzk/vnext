CREATE TABLE `custom_domains` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`domain` text NOT NULL,
	`status` text NOT NULL DEFAULT 'pending',
	`cf_hostname_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_custom_domains_domain` ON `custom_domains` (`domain`);
--> statement-breakpoint
CREATE INDEX `idx_custom_domains_project_id` ON `custom_domains` (`project_id`);
--> statement-breakpoint
CREATE INDEX `idx_custom_domains_user_id` ON `custom_domains` (`user_id`);
