CREATE TABLE `announcements` (
  `id` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL,
  `content` text NOT NULL,
  `level` text DEFAULT 'info' NOT NULL,
  `status` text DEFAULT 'draft' NOT NULL,
  `published_at` integer,
  `created_by_admin_user_id` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_announcements_status_updated` ON `announcements` (`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE `announcement_reads` (
  `id` text PRIMARY KEY NOT NULL,
  `announcement_id` text NOT NULL,
  `user_id` text NOT NULL,
  `read_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_announcement_reads_announcement_user` ON `announcement_reads` (`announcement_id`,`user_id`);
--> statement-breakpoint
CREATE INDEX `idx_announcement_reads_user_read` ON `announcement_reads` (`user_id`,`read_at`);
