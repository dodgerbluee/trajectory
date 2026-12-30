-- The earliest databases required an email address. schema.sql no longer does.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
