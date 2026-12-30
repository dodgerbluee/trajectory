-- Units each user sees: 'us' or 'metric'. NULL means they never picked, so the app goes by their browser's region.
-- Measurements are always stored in pounds, inches and degrees Fahrenheit.

ALTER TABLE users ADD COLUMN IF NOT EXISTS units VARCHAR(10);

-- People who used the app before there was a choice keep what they are used to.
UPDATE users SET units = 'us' WHERE units IS NULL;
