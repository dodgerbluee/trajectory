-- Whether the user has the contributor badge, turned on with the code in the thank-you message for a coffee.
ALTER TABLE users ADD COLUMN IF NOT EXISTS contributor BOOLEAN NOT NULL DEFAULT FALSE;
