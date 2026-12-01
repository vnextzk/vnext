ALTER TABLE `projects` ADD `access_password` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `password_enabled` integer NOT NULL DEFAULT 0;
