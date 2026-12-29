-- Accent color each user picked in Settings. NULL means they never picked one.

ALTER TABLE users ADD COLUMN IF NOT EXISTS accent VARCHAR(20);
