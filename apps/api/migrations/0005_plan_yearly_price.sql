ALTER TABLE `plans` ADD `yearly_price_cents` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE `plans`
SET `yearly_price_cents` = CASE
	WHEN `code` = 'pro' THEN 24000
	ELSE 0
END;
