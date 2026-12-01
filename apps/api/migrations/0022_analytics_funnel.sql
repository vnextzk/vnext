CREATE TABLE `analytics_events` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `anonymous_id` text,
  `user_id` text,
  `session_id` text,
  `project_id` text,
  `deployment_id` text,
  `source` text NOT NULL,
  `path` text,
  `referrer` text,
  `utm_source` text,
  `utm_medium` text,
  `utm_campaign` text,
  `properties_json` text,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_analytics_events_name_created` ON `analytics_events` (`name`, `created_at`);
--> statement-breakpoint
CREATE INDEX `idx_analytics_events_user_created` ON `analytics_events` (`user_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX `idx_analytics_events_session_created` ON `analytics_events` (`session_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX `idx_analytics_events_project_created` ON `analytics_events` (`project_id`, `created_at`);
--> statement-breakpoint
CREATE TABLE `user_activation_facts` (
  `user_id` text PRIMARY KEY NOT NULL,
  `anonymous_id` text,
  `first_session_id` text,
  `registered_at` integer,
  `first_dashboard_at` integer,
  `first_project_created_at` integer,
  `first_deploy_started_at` integer,
  `first_web_deploy_started_at` integer,
  `first_cli_deploy_started_at` integer,
  `first_deploy_succeeded_at` integer,
  `first_deploy_source` text,
  `first_deployment_id` text,
  `first_project_id` text,
  `first_url_copied_at` integer,
  `first_url_opened_at` integer,
  `second_deploy_succeeded_at` integer,
  `first_cli_auth_created_at` integer,
  `first_cli_auth_approved_at` integer,
  `first_agent_entry_at` integer,
  `last_seen_at` integer,
  `utm_source` text,
  `utm_medium` text,
  `utm_campaign` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_user_activation_registered` ON `user_activation_facts` (`registered_at`);
--> statement-breakpoint
CREATE INDEX `idx_user_activation_first_deploy` ON `user_activation_facts` (`first_deploy_succeeded_at`);
--> statement-breakpoint
CREATE INDEX `idx_user_activation_last_seen` ON `user_activation_facts` (`last_seen_at`);
--> statement-breakpoint
CREATE TABLE `daily_funnel_stats` (
  `id` text PRIMARY KEY NOT NULL,
  `date` text NOT NULL,
  `home_uv` integer DEFAULT 0 NOT NULL,
  `cta_click_uv` integer DEFAULT 0 NOT NULL,
  `register_completed` integer DEFAULT 0 NOT NULL,
  `dashboard_uv` integer DEFAULT 0 NOT NULL,
  `project_created_users` integer DEFAULT 0 NOT NULL,
  `deploy_started_users` integer DEFAULT 0 NOT NULL,
  `web_deploy_succeeded_users` integer DEFAULT 0 NOT NULL,
  `cli_deploy_succeeded_users` integer DEFAULT 0 NOT NULL,
  `total_deploy_succeeded_users` integer DEFAULT 0 NOT NULL,
  `deploy_failed_count` integer DEFAULT 0 NOT NULL,
  `url_copied_users` integer DEFAULT 0 NOT NULL,
  `url_opened_users` integer DEFAULT 0 NOT NULL,
  `d7_returned_users` integer DEFAULT 0 NOT NULL,
  `d7_second_deploy_users` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_daily_funnel_stats_date` ON `daily_funnel_stats` (`date`);
