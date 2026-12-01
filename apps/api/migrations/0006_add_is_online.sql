ALTER TABLE `projects` ADD `is_online` integer NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE `projects` ADD `offline_at` integer;
