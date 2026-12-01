ALTER TABLE plans ADD COLUMN allow_password_access integer NOT NULL DEFAULT 0;--> statement-breakpoint
UPDATE plans SET allow_password_access = 1 WHERE code = 'pro';
