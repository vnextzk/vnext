-- Migration: Revert dynamic content to plain text + add promo_active to plans
-- This migration is the FINAL version for i18n.
-- Dynamic content (announcements, messages, message_templates) stays as plain text.
-- Plans: replace promo_name (text) with promo_active (boolean).

-- 1. Plans: add promo_active column, migrate data from promo_name
ALTER TABLE plans ADD COLUMN promo_active INTEGER NOT NULL DEFAULT 0;
UPDATE plans SET promo_active = 1 WHERE promo_name IS NOT NULL AND promo_name != '';
ALTER TABLE plans DROP COLUMN promo_name;
