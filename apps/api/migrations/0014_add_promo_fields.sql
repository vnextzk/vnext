ALTER TABLE plans ADD COLUMN original_price_cents integer NOT NULL DEFAULT 0;
ALTER TABLE plans ADD COLUMN original_yearly_price_cents integer NOT NULL DEFAULT 0;
ALTER TABLE plans ADD COLUMN promo_price_cents integer NOT NULL DEFAULT 0;
ALTER TABLE plans ADD COLUMN promo_yearly_price_cents integer NOT NULL DEFAULT 0;
ALTER TABLE plans ADD COLUMN promo_name text;
ALTER TABLE plans ADD COLUMN promo_ends_at integer;
