-- Times were kept as the clock on the wall in TZ, without saying which zone. Sessions and locks ran an
-- hour long or short when daylight saving changed, and another TZ moved every time already stored.
--
-- This connection uses the same TZ that wrote them, so each becomes the moment it stood for. In the hour
-- that the clock repeats in autumn, the two cannot be told apart. Those are taken as the first one, which is how the
-- app has shown them so far.
CREATE FUNCTION pg_temp.moment(wall TIMESTAMP) RETURNS TIMESTAMPTZ LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    -- One zone moves its clock by half an hour
    (SELECT MIN(wall::timestamptz - step) FROM unnest(ARRAY[INTERVAL '1 hour', INTERVAL '30 minutes']) AS step
     WHERE (wall::timestamptz - step)::timestamp = wall),
    wall::timestamptz)
$$;

DO $$
DECLARE
  found RECORD;
BEGIN
  FOR found IN
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = current_schema() AND data_type = 'timestamp without time zone'
      AND table_name IN (
        'migrations', 'users', 'people', 'measurements', 'medical_events', 'visits', 'illnesses', 'audit_events',
        'measurement_attachments', 'visit_attachments', 'person_attachments', 'user_sessions', 'oauth_states', 'oauth_providers')
  LOOP
    EXECUTE format('ALTER TABLE %I ALTER COLUMN %I TYPE TIMESTAMPTZ USING pg_temp.moment(%I)',
      found.table_name, found.column_name, found.column_name);
  END LOOP;
END $$;

DROP FUNCTION pg_temp.moment(TIMESTAMP);
