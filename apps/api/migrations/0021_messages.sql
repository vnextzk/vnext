CREATE TABLE `message_templates` (
  `id` text PRIMARY KEY NOT NULL,
  `code` text NOT NULL,
  `name` text NOT NULL,
  `type` text DEFAULT 'operation' NOT NULL,
  `scenario` text DEFAULT 'manual' NOT NULL,
  `level` text DEFAULT 'info' NOT NULL,
  `title_template` text NOT NULL,
  `content_template` text NOT NULL,
  `variables_json` text DEFAULT '[]' NOT NULL,
  `status` text DEFAULT 'active' NOT NULL,
  `created_by_admin_user_id` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_message_templates_code` ON `message_templates` (`code`);
--> statement-breakpoint
CREATE INDEX `idx_message_templates_status_scenario` ON `message_templates` (`status`, `scenario`);
--> statement-breakpoint
CREATE TABLE `messages` (
  `id` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL,
  `content` text NOT NULL,
  `type` text DEFAULT 'admin' NOT NULL,
  `level` text DEFAULT 'info' NOT NULL,
  `source` text DEFAULT 'manual' NOT NULL,
  `template_id` text,
  `target_type` text DEFAULT 'user' NOT NULL,
  `sender_admin_user_id` text,
  `metadata_json` text DEFAULT '{}' NOT NULL,
  `status` text DEFAULT 'sent' NOT NULL,
  `sent_at` integer,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_messages_status_sent` ON `messages` (`status`, `sent_at`);
--> statement-breakpoint
CREATE INDEX `idx_messages_template` ON `messages` (`template_id`);
--> statement-breakpoint
CREATE TABLE `message_recipients` (
  `id` text PRIMARY KEY NOT NULL,
  `message_id` text NOT NULL,
  `user_id` text NOT NULL,
  `read_at` integer,
  `deleted_at` integer,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_message_recipients_message_user` ON `message_recipients` (`message_id`, `user_id`);
--> statement-breakpoint
CREATE INDEX `idx_message_recipients_user_created` ON `message_recipients` (`user_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX `idx_message_recipients_user_read` ON `message_recipients` (`user_id`, `read_at`);
--> statement-breakpoint
INSERT INTO `message_templates` (
  `id`,
  `code`,
  `name`,
  `type`,
  `scenario`,
  `level`,
  `title_template`,
  `content_template`,
  `variables_json`,
  `status`,
  `created_by_admin_user_id`,
  `created_at`,
  `updated_at`
) VALUES
  (
    'tpl_project_deleted_by_admin',
    'project_deleted_by_admin',
    '项目删除通知',
    'operation',
    'project_delete',
    'warning',
    '你的项目 {{project_name}} 已被删除',
    '管理员删除了你的项目 {{project_name}}。原因：{{reason}}',
    '["project_name","reason","username"]',
    'active',
    null,
    unixepoch() * 1000,
    unixepoch() * 1000
  ),
  (
    'tpl_user_plan_changed',
    'user_plan_changed',
    '套餐调整通知',
    'operation',
    'plan_change',
    'info',
    '你的套餐已调整为 {{plan_name}}',
    '管理员已将你的套餐调整为 {{plan_name}}，有效期至 {{expires_at}}。',
    '["plan_name","expires_at","username"]',
    'active',
    null,
    unixepoch() * 1000,
    unixepoch() * 1000
  );
