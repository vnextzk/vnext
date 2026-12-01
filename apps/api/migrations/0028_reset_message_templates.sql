-- Reset incompatible historical message templates before the new i18n template model goes live.
-- Existing admin/user messages are kept; admins should recreate active templates with #variable# placeholders.
DELETE FROM `message_templates`;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uniq_active_message_templates_type`
ON `message_templates` (`type`)
WHERE `status` = 'active';
