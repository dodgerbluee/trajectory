-- Trajectory database schema (single source of truth for 0.1.0)
-- Idempotent: safe to run on fresh install (IF NOT EXISTS / no-op when objects exist)
-- Applied by the app on startup (backend db migrations runner).

-- Helper function for updated_at timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Auth: users (must exist before families/family_members)
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    username VARCHAR(255) NOT NULL,
    display_name VARCHAR(255),
    avatar VARCHAR(255),
    disabled BOOLEAN NOT NULL DEFAULT FALSE,
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_instance_admin BOOLEAN NOT NULL DEFAULT FALSE,
    theme VARCHAR(20) DEFAULT 'system',
    date_format VARCHAR(20) DEFAULT 'MM/DD/YYYY',
    accent VARCHAR(20),
    contributor BOOLEAN NOT NULL DEFAULT FALSE,
    onboarding_completed BOOLEAN NOT NULL DEFAULT false,
    self_record_prompt_dismissed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login_at TIMESTAMPTZ,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower_unique ON users (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Families and membership (before children)
CREATE TABLE IF NOT EXISTS families (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS family_members (
    family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL DEFAULT 'parent' CHECK (role IN ('owner', 'parent', 'read_only')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (family_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_family_members_user ON family_members(user_id);

CREATE TABLE IF NOT EXISTS family_invites (
    id SERIAL PRIMARY KEY,
    family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL CHECK (role IN ('parent', 'read_only')),
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_family_invites_family ON family_invites(family_id);
CREATE INDEX IF NOT EXISTS idx_family_invites_token ON family_invites(token_hash);
CREATE INDEX IF NOT EXISTS idx_family_invites_expires ON family_invites(expires_at);

-- People (belong to a family)
-- The `people` table represents every individual tracked in the app:
-- both children and the adult account holders themselves. When user_id
-- is non-null the row is the self-record for that user (linked back to
-- users.id). Adult-only features (e.g. privacy) can branch on
-- user_id IS NOT NULL or on date_of_birth.
--
-- ON DELETE CASCADE on user_id is intentional: deleting a user account
-- purges that user's self-row and all linked medical history (visits,
-- illnesses, measurements, attachments). Rows where user_id IS NULL
-- belong to the family, not the deleting user, and are preserved.
CREATE TABLE IF NOT EXISTS people (
    id SERIAL PRIMARY KEY,
    family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE RESTRICT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    date_of_birth DATE NOT NULL,
    gender VARCHAR(20) NOT NULL CHECK (gender IN ('male', 'female')),
    avatar VARCHAR(255),
    notes TEXT,
    due_date DATE,
    birth_weight DECIMAL(5,2),
    birth_weight_ounces INTEGER,
    birth_height DECIMAL(6,2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT people_user_id_unique UNIQUE (user_id),
    CONSTRAINT check_birth_weight_ounces CHECK (birth_weight_ounces IS NULL OR (birth_weight_ounces >= 0 AND birth_weight_ounces < 16))
);
CREATE INDEX IF NOT EXISTS idx_people_family ON people(family_id);
CREATE INDEX IF NOT EXISTS idx_people_user_id ON people(user_id) WHERE user_id IS NOT NULL;

-- Measurements and medical events: from an early version. Nothing adds to them now, but exports still include what is there.
CREATE TABLE IF NOT EXISTS measurements (
    id SERIAL PRIMARY KEY,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    measurement_date DATE NOT NULL,
    label VARCHAR(255),
    weight_value DECIMAL(5,2),
    weight_ounces INTEGER,
    weight_percentile DECIMAL(5,2),
    height_value DECIMAL(6,2),
    height_percentile DECIMAL(5,2),
    head_circumference_value DECIMAL(6,2),
    head_circumference_percentile DECIMAL(5,2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT check_has_measurement CHECK (
        weight_value IS NOT NULL OR height_value IS NOT NULL OR head_circumference_value IS NOT NULL
    ),
    CONSTRAINT check_percentile_range CHECK (
        (weight_percentile IS NULL OR (weight_percentile >= 0 AND weight_percentile <= 100)) AND
        (height_percentile IS NULL OR (height_percentile >= 0 AND height_percentile <= 100)) AND
        (head_circumference_percentile IS NULL OR (head_circumference_percentile >= 0 AND head_circumference_percentile <= 100))
    ),
    CONSTRAINT check_weight_ounces_range CHECK (weight_ounces IS NULL OR (weight_ounces >= 0 AND weight_ounces < 16))
);

CREATE TABLE IF NOT EXISTS medical_events (
    id SERIAL PRIMARY KEY,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL CHECK (event_type IN ('doctor_visit', 'illness')),
    start_date DATE NOT NULL,
    end_date DATE,
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT check_date_range CHECK (end_date IS NULL OR end_date >= start_date)
);

-- Visits (wellness, sick, injury, vision, dental; no next_appointment_date)
CREATE TABLE IF NOT EXISTS visits (
    id SERIAL PRIMARY KEY,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    visit_date DATE NOT NULL,
    visit_time TIME,
    visit_type VARCHAR(50) NOT NULL CHECK (visit_type IN ('wellness', 'sick', 'injury', 'vision', 'dental')),
    location VARCHAR(255),
    doctor_name VARCHAR(255),
    title VARCHAR(255),
    weight_value DECIMAL(5,2),
    weight_ounces INTEGER,
    weight_percentile DECIMAL(5,2),
    height_value DECIMAL(6,2),
    height_percentile DECIMAL(5,2),
    head_circumference_value DECIMAL(6,2),
    head_circumference_percentile DECIMAL(5,2),
    bmi_value DECIMAL(5,2),
    bmi_percentile DECIMAL(5,2),
    blood_pressure VARCHAR(20),
    heart_rate INTEGER,
    symptoms TEXT,
    temperature DECIMAL(5,2),
    illness_start_date DATE,
    end_date DATE,
    injury_type VARCHAR(100),
    injury_location VARCHAR(255),
    treatment TEXT,
    vision_prescription TEXT,
    needs_glasses BOOLEAN,
    ordered_glasses BOOLEAN,
    ordered_contacts BOOLEAN,
    vision_refraction JSONB,
    dental_procedure_type VARCHAR(100),
    dental_notes TEXT,
    cleaning_type VARCHAR(50),
    cavities_found INTEGER,
    cavities_filled INTEGER,
    xrays_taken BOOLEAN,
    fluoride_treatment BOOLEAN,
    sealants_applied BOOLEAN,
    dental_procedures JSONB,
    vaccines_administered TEXT,
    prescriptions JSONB,
    tags TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT check_visits_weight_ounces CHECK (weight_ounces IS NULL OR (weight_ounces >= 0 AND weight_ounces < 16)),
    CONSTRAINT check_visits_percentile CHECK (
        (weight_percentile IS NULL OR (weight_percentile >= 0 AND weight_percentile <= 100)) AND
        (height_percentile IS NULL OR (height_percentile >= 0 AND height_percentile <= 100)) AND
        (head_circumference_percentile IS NULL OR (head_circumference_percentile >= 0 AND head_circumference_percentile <= 100)) AND
        (bmi_percentile IS NULL OR (bmi_percentile >= 0 AND bmi_percentile <= 100))
    ),
    CONSTRAINT check_visits_temperature CHECK (temperature IS NULL OR (temperature >= 95.0 AND temperature <= 110.0)),
    CONSTRAINT check_visits_illness_start_date CHECK (illness_start_date IS NULL OR illness_start_date <= visit_date),
    CONSTRAINT check_visits_end_date CHECK (end_date IS NULL OR end_date >= COALESCE(illness_start_date, visit_date)),
    CONSTRAINT check_heart_rate_range CHECK (heart_rate IS NULL OR (heart_rate >= 40 AND heart_rate <= 250)),
    CONSTRAINT check_cavities_found CHECK (cavities_found IS NULL OR cavities_found >= 0),
    CONSTRAINT check_cavities_filled CHECK (cavities_filled IS NULL OR cavities_filled >= 0),
    CONSTRAINT check_cavities_filled_vs_found CHECK (
        cavities_filled IS NULL OR cavities_found IS NULL OR cavities_filled <= cavities_found
    )
);

-- Visit–illness join (illnesses recorded at a visit)
CREATE TABLE IF NOT EXISTS visit_illnesses (
    id SERIAL PRIMARY KEY,
    visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
    illness_type VARCHAR(100) NOT NULL
);

-- Illnesses (standalone; types in illness_illness_types)
CREATE TABLE IF NOT EXISTS illnesses (
    id SERIAL PRIMARY KEY,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    start_date DATE NOT NULL,
    end_date DATE,
    symptoms TEXT,
    temperature DECIMAL(5,2) CHECK (temperature IS NULL OR (temperature >= 95.0 AND temperature <= 110.0)),
    severity INTEGER CHECK (severity IS NULL OR (severity >= 1 AND severity <= 10)),
    visit_id INTEGER REFERENCES visits(id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT check_illnesses_end_date CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS illness_illness_types (
    illness_id INTEGER NOT NULL REFERENCES illnesses(id) ON DELETE CASCADE,
    illness_type VARCHAR(100) NOT NULL CHECK (illness_type IN (
        'flu', 'strep', 'rsv', 'covid', 'cold', 'stomach_bug',
        'ear_infection', 'hand_foot_mouth', 'croup', 'pink_eye', 'other'
    )),
    PRIMARY KEY (illness_id, illness_type)
);
CREATE INDEX IF NOT EXISTS idx_illness_illness_types_illness ON illness_illness_types(illness_id);
CREATE INDEX IF NOT EXISTS idx_illness_illness_types_type ON illness_illness_types(illness_type);

-- Attachments
CREATE SEQUENCE IF NOT EXISTS attachment_id_seq;

CREATE TABLE IF NOT EXISTS measurement_attachments (
    id INTEGER PRIMARY KEY DEFAULT nextval('attachment_id_seq'),
    measurement_id INTEGER NOT NULL REFERENCES measurements(id) ON DELETE CASCADE,
    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(255) NOT NULL UNIQUE,
    file_type VARCHAR(100) NOT NULL,
    file_size INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS visit_attachments (
    id INTEGER PRIMARY KEY DEFAULT nextval('attachment_id_seq'),
    visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(255) NOT NULL UNIQUE,
    file_type VARCHAR(100) NOT NULL,
    file_size INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS person_attachments (
    id INTEGER PRIMARY KEY DEFAULT nextval('attachment_id_seq'),
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    document_type VARCHAR(50) NOT NULL DEFAULT 'vaccine_report',
    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(255) NOT NULL UNIQUE,
    file_type VARCHAR(100) NOT NULL,
    file_size INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Sessions and auth support
CREATE TABLE IF NOT EXISTS user_sessions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    user_agent TEXT,
    ip_address VARCHAR(45)
);

-- Single sign-on (OpenID Connect)
CREATE TABLE IF NOT EXISTS oauth_providers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    display_name VARCHAR(255) NOT NULL,
    provider_type VARCHAR(50) NOT NULL,
    client_id TEXT NOT NULL,
    client_secret TEXT NOT NULL,
    issuer_url TEXT NOT NULL,
    scopes TEXT NOT NULL DEFAULT 'openid,profile,email',
    auto_register BOOLEAN NOT NULL DEFAULT TRUE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Who signs in with what. provider_id is empty for the provider from OAUTH_PROVIDER, which has no row.
-- The dates are empty for connections from before they were recorded.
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

-- Trips to a provider under way, each good for one answer within ten minutes
CREATE TABLE IF NOT EXISTS oauth_states (
    id SERIAL PRIMARY KEY,
    state VARCHAR(255) NOT NULL UNIQUE,
    code_verifier TEXT NOT NULL,
    nonce VARCHAR(255) NOT NULL,
    redirect_uri TEXT,
    provider_id INTEGER REFERENCES oauth_providers(id) ON DELETE CASCADE,
    link_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    session_id INTEGER REFERENCES user_sessions(id) ON DELETE CASCADE,
    confirms BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Logins whose username or email an account already has, until its password is entered. The browser holds the token.
CREATE TABLE IF NOT EXISTS oauth_pending_connections (
    token_hash VARCHAR(255) PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider_id INTEGER REFERENCES oauth_providers(id) ON DELETE CASCADE,
    issuer TEXT NOT NULL,
    subject VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_pending_connections_user ON oauth_pending_connections(user_id);

-- Global instance settings (e.g. log_level for admin)
CREATE TABLE IF NOT EXISTS instance_settings (
    key VARCHAR(255) PRIMARY KEY,
    value TEXT NOT NULL
);
INSERT INTO instance_settings (key, value) VALUES ('log_level', 'info')
ON CONFLICT (key) DO NOTHING;

-- Audit (change history for visits and illnesses, and people moved between families)
CREATE TABLE IF NOT EXISTS audit_events (
    id BIGSERIAL PRIMARY KEY,
    entity_type VARCHAR(50) NOT NULL CHECK (entity_type IN ('visit', 'illness', 'person')),
    entity_id INTEGER NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('created', 'updated', 'deleted', 'moved')),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    request_id UUID,
    changes JSONB NOT NULL,
    summary TEXT
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_measurements_person_date ON measurements(person_id, measurement_date DESC);
CREATE INDEX IF NOT EXISTS idx_medical_events_person_date ON medical_events(person_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_visits_person_date ON visits(person_id, visit_date DESC);
CREATE INDEX IF NOT EXISTS idx_visits_type ON visits(visit_type);
CREATE INDEX IF NOT EXISTS idx_visits_injury_type ON visits(injury_type) WHERE injury_type IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_visit_illnesses_visit ON visit_illnesses(visit_id);
CREATE INDEX IF NOT EXISTS idx_visit_illnesses_type ON visit_illnesses(illness_type);
CREATE INDEX IF NOT EXISTS idx_illnesses_person_date ON illnesses(person_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_illnesses_severity ON illnesses(severity) WHERE severity IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_measurement_attachments_measurement ON measurement_attachments(measurement_id);
CREATE INDEX IF NOT EXISTS idx_visit_attachments_visit ON visit_attachments(visit_id);
CREATE INDEX IF NOT EXISTS idx_person_attachments_person ON person_attachments(person_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON user_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON user_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_audit_events_entity ON audit_events (entity_type, entity_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_user ON audit_events (user_id, changed_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_events_changed_at ON audit_events (changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_changes_gin ON audit_events USING GIN (changes);

-- Triggers (idempotent)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_people_updated_at') THEN
        CREATE TRIGGER update_people_updated_at BEFORE UPDATE ON people
            FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    END IF;
END $$;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_measurements_updated_at') THEN
        CREATE TRIGGER update_measurements_updated_at BEFORE UPDATE ON measurements
            FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    END IF;
END $$;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_medical_events_updated_at') THEN
        CREATE TRIGGER update_medical_events_updated_at BEFORE UPDATE ON medical_events
            FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    END IF;
END $$;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_visits_updated_at') THEN
        CREATE TRIGGER update_visits_updated_at BEFORE UPDATE ON visits
            FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    END IF;
END $$;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_illnesses_updated_at') THEN
        CREATE TRIGGER update_illnesses_updated_at BEFORE UPDATE ON illnesses
            FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    END IF;
END $$;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_users_updated_at') THEN
        CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
            FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    END IF;
END $$;
