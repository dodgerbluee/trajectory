-- Several single sign-on connections for each person, one row each, instead of one in columns of users.
--
-- Whoever can sign in through a provider now still can afterwards. Until now only the provider's address and
-- the id it gives someone counted, so two providers with one address both let the same people in: each gets
-- the connection. Connections that lead to no provider are dropped with the columns.
--
-- The provider from OAUTH_PROVIDER has no row, so its connections have no provider_id. The app puts its name
-- and address into trajectory.env_provider and trajectory.env_issuer before it runs this.
CREATE TABLE IF NOT EXISTS sso_connections (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_id INTEGER REFERENCES oauth_providers(id) ON DELETE CASCADE,
  issuer TEXT NOT NULL,
  subject VARCHAR(255) NOT NULL,
  connected_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sso_connections_user ON sso_connections (user_id, COALESCE(provider_id, 0));
CREATE UNIQUE INDEX IF NOT EXISTS idx_sso_connections_subject ON sso_connections (COALESCE(provider_id, 0), issuer, subject);

DO $$
DECLARE
  env_provider TEXT := NULLIF(current_setting('trajectory.env_provider', TRUE), '');
  env_issuer TEXT := NULLIF(current_setting('trajectory.env_issuer', TRUE), '');
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'oauth_provider_id') THEN
    WITH providers AS (
      -- The address as issuerOf() in addresses.ts writes it
      SELECT id, name, RTRIM(REGEXP_REPLACE(RTRIM(BTRIM(issuer_url, E' \t\r\n'), '/'), '/\.well-known/openid-configuration$', ''), '/') AS issuer
      FROM oauth_providers
      UNION ALL
      SELECT NULL, env_provider, env_issuer
      WHERE env_provider IS NOT NULL AND NOT EXISTS (SELECT 1 FROM oauth_providers WHERE name = env_provider AND enabled)
    ), logins AS (
      SELECT id AS user_id, oauth_provider AS provider, oauth_provider_id AS subject,
        -- From before issuers were stored: the one their provider has now
        COALESCE(oauth_issuer, (SELECT p.issuer FROM providers p WHERE p.name = oauth_provider ORDER BY p.id NULLS LAST LIMIT 1)) AS issuer
      FROM users
      WHERE oauth_provider IS NOT NULL AND oauth_provider_id IS NOT NULL
    )
    INSERT INTO sso_connections (user_id, provider_id, issuer, subject)
    SELECT DISTINCT ON (p.id, l.issuer, l.subject) l.user_id, p.id, l.issuer, l.subject
    FROM providers p
    JOIN logins l ON l.issuer IS NOT NULL AND (l.issuer = p.issuer OR l.provider = p.name)
    ORDER BY p.id, l.issuer, l.subject, (l.provider = p.name) DESC, l.user_id
    ON CONFLICT DO NOTHING;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = current_schema() AND table_name = 'oauth_states' AND column_name = 'provider_name') THEN
    -- They last ten minutes. Whoever is signing in right now starts again.
    DELETE FROM oauth_states;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = current_schema() AND table_name = 'oauth_pending_connections' AND column_name = 'provider_name') THEN
    DELETE FROM oauth_pending_connections;
  END IF;
END $$;

DROP INDEX IF EXISTS idx_users_oauth_identity_unique;
ALTER TABLE users DROP COLUMN IF EXISTS oauth_provider;
ALTER TABLE users DROP COLUMN IF EXISTS oauth_issuer;
ALTER TABLE users DROP COLUMN IF EXISTS oauth_provider_id;

-- A sign-in under way, and one that waits for a password, go with their provider. Empty for the one from OAUTH_PROVIDER.
ALTER TABLE oauth_states ADD COLUMN IF NOT EXISTS provider_id INTEGER REFERENCES oauth_providers(id) ON DELETE CASCADE;
ALTER TABLE oauth_states DROP COLUMN IF EXISTS provider_name;
ALTER TABLE oauth_pending_connections ADD COLUMN IF NOT EXISTS provider_id INTEGER REFERENCES oauth_providers(id) ON DELETE CASCADE;
ALTER TABLE oauth_pending_connections DROP COLUMN IF EXISTS provider_name;
