CREATE TABLE `admin_audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`admin_user_id` text NOT NULL,
	`action` text NOT NULL,
	`target_type` text,
	`target_id` text,
	`payload_json` text,
	`ip` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_admin_audit_admin_created` ON `admin_audit_logs` (`admin_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_admin_audit_target` ON `admin_audit_logs` (`target_type`,`target_id`);--> statement-breakpoint
CREATE TABLE `admin_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`admin_user_id` text NOT NULL,
	`session_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	`ip` text,
	`user_agent` text,
	`created_at` integer NOT NULL,
	`last_seen_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_admin_sessions_hash` ON `admin_sessions` (`session_hash`);--> statement-breakpoint
CREATE INDEX `idx_admin_sessions_admin_user` ON `admin_sessions` (`admin_user_id`);--> statement-breakpoint
CREATE TABLE `admin_users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_admin_users_username` ON `admin_users` (`username`);--> statement-breakpoint
CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`project_id` text,
	`event_type` text NOT NULL,
	`payload_json` text,
	`ip` text,
	`user_agent` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_audit_user_created` ON `audit_events` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_project_created` ON `audit_events` (`project_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `daily_project_stats` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`date` text NOT NULL,
	`html_pv` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_daily_stats_project_date` ON `daily_project_stats` (`project_id`,`date`);--> statement-breakpoint
CREATE INDEX `idx_daily_stats_date` ON `daily_project_stats` (`date`);--> statement-breakpoint
CREATE TABLE `deployments` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`status` text NOT NULL,
	`source` text NOT NULL,
	`source_zip_bucket` text,
	`source_zip_key` text,
	`source_zip_size` integer,
	`source_zip_sha256` text,
	`r2_bucket` text,
	`r2_prefix` text,
	`url` text,
	`auto_strip_root` text,
	`file_count` integer,
	`unpacked_size` integer,
	`error_code` text,
	`error_message` text,
	`started_at` integer,
	`finished_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_deployments_project_created` ON `deployments` (`project_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_deployments_project_status` ON `deployments` (`project_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_deployments_user_created` ON `deployments` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `email_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`scene` text NOT NULL,
	`code_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`ip` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_email_codes_email_scene` ON `email_codes` (`email`,`scene`);--> statement-breakpoint
CREATE INDEX `idx_email_codes_expires_at` ON `email_codes` (`expires_at`);--> statement-breakpoint
CREATE TABLE `email_send_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`scene` text NOT NULL,
	`ip` text,
	`provider` text NOT NULL,
	`status` text NOT NULL,
	`error_code` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_email_logs_email_created` ON `email_send_logs` (`email`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_email_logs_ip_created` ON `email_send_logs` (`ip`,`created_at`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`random_subdomain` text NOT NULL,
	`custom_subdomain` text,
	`current_deployment_id` text,
	`previous_deployment_id` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`route_status` text DEFAULT 'pending' NOT NULL,
	`deleted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_projects_user_id` ON `projects` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_projects_user_name` ON `projects` (`user_id`,`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_projects_random_subdomain` ON `projects` (`random_subdomain`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_projects_custom_subdomain` ON `projects` (`custom_subdomain`);--> statement-breakpoint
CREATE INDEX `idx_projects_status` ON `projects` (`status`);--> statement-breakpoint
CREATE TABLE `rollback_events` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`from_deployment_id` text NOT NULL,
	`to_deployment_id` text NOT NULL,
	`status` text NOT NULL,
	`error_code` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_rollback_project_created` ON `rollback_events` (`project_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`session_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	`ip` text,
	`user_agent` text,
	`created_at` integer NOT NULL,
	`last_seen_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_sessions_hash` ON `sessions` (`session_hash`);--> statement-breakpoint
CREATE INDEX `idx_sessions_user_id` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_sessions_expires_at` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `subdomain_bindings` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`subdomain` text NOT NULL,
	`type` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_subdomain_bindings_subdomain` ON `subdomain_bindings` (`subdomain`);--> statement-breakpoint
CREATE INDEX `idx_subdomain_bindings_project` ON `subdomain_bindings` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_subdomain_bindings_user` ON `subdomain_bindings` (`user_id`);--> statement-breakpoint
CREATE TABLE `system_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`description` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`email` text NOT NULL,
	`email_verified_at` integer,
	`plan` text DEFAULT 'free' NOT NULL,
	`plan_expires_at` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`cli_token` text,
	`token_reset_at` integer,
	`token_last_used_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_users_username` ON `users` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_users_email` ON `users` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_users_cli_token` ON `users` (`cli_token`);--> statement-breakpoint
CREATE INDEX `idx_users_status` ON `users` (`status`);
