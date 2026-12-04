ALTER TABLE raffle_prizes ADD COLUMN IF NOT EXISTS scripted_user_ids uuid[] NOT NULL DEFAULT '{}';
