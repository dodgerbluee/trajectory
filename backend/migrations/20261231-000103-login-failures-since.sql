-- When the failures now counted began, so that old ones run out.
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_failures_since TIMESTAMP;
