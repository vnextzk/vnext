ALTER TABLE users ADD COLUMN agreed_terms_at integer;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN agreed_terms_version text;
--> statement-breakpoint
ALTER TABLE pending_registrations ADD COLUMN agreed_terms_at integer;
--> statement-breakpoint
ALTER TABLE pending_registrations ADD COLUMN agreed_terms_version text;
