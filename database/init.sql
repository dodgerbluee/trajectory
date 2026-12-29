-- Trajectory database schema (consolidated from all migrations)
-- PostgreSQL
-- This is the initial schema that includes all changes from previous migrations:
-- - Base schema (schema.sql)
-- - Migration 20260203-000000-email-optional.sql: Make email optional on users
-- - Migration 20260204-000000-temperature-decimal.sql: Change temperature type to DECIMAL(5,2)
-- - Migration 20260501-000000-rename-child-to-person.sql: Rename children→people, child_id→person_id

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
    email VARCHAR(255),
    password_hash VARCHAR(255) NOT NULL,
    username VARCHAR(255) NOT NULL,
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_instance_admin BOOLEAN NOT NULL DEFAULT FALSE,
    theme VARCHAR(20) DEFAULT 'system',
    date_format VARCHAR(20) DEFAULT 'MM/DD/YYYY',
    accent VARCHAR(20),
    onboarding_completed BOOLEAN NOT NULL DEFAULT false,
    self_record_prompt_dismissed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    last_login_at TIMESTAMP,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower_unique ON users (LOWER(username));
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique_nullable ON users (email) WHERE email IS NOT NULL;

-- Families and membership (before people)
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
    created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_family_invites_family ON family_invites(family_id);
CREATE INDEX IF NOT EXISTS idx_family_invites_token ON family_invites(token_hash);
CREATE INDEX IF NOT EXISTS idx_family_invites_expires ON family_invites(expires_at);

-- People (belong to a family).
-- Represents every individual tracked in the app: both children and
-- adult account holders. When user_id is non-null the row is the
-- self-record for that user.
-- ON DELETE CASCADE on user_id: deleting a user purges their self-row
-- and all linked medical history. Rows where user_id IS NULL belong
-- to the family and are preserved.
CREATE TABLE IF NOT EXISTS people (
    id SERIAL PRIMARY KEY,
    family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE RESTRICT,
    user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    date_of_birth DATE NOT NULL,
    gender VARCHAR(20) NOT NULL CHECK (gender IN ('male', 'female')),
    avatar VARCHAR(255),
    notes TEXT,
    due_date DATE,
    birth_weight DECIMAL(5,2),
    birth_weight_ounces INTEGER,
    birth_height DECIMAL(6,2),
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT check_birth_weight_ounces CHECK (birth_weight_ounces IS NULL OR (birth_weight_ounces >= 0 AND birth_weight_ounces < 16))
);
CREATE INDEX IF NOT EXISTS idx_people_family ON people(family_id);
CREATE INDEX IF NOT EXISTS idx_people_user_id ON people(user_id) WHERE user_id IS NOT NULL;

-- Measurements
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
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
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

-- Medical events
CREATE TABLE IF NOT EXISTS medical_events (
    id SERIAL PRIMARY KEY,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL CHECK (event_type IN ('doctor_visit', 'illness')),
    start_date DATE NOT NULL,
    end_date DATE,
    description TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT check_date_range CHECK (end_date IS NULL OR end_date >= start_date)
);

-- Visits (wellness, sick, injury, vision, dental)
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
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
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
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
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
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS visit_attachments (
    id INTEGER PRIMARY KEY DEFAULT nextval('attachment_id_seq'),
    visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(255) NOT NULL UNIQUE,
    file_type VARCHAR(100) NOT NULL,
    file_size INTEGER NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS person_attachments (
    id INTEGER PRIMARY KEY DEFAULT nextval('attachment_id_seq'),
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    document_type VARCHAR(50) NOT NULL DEFAULT 'vaccine_report',
    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(255) NOT NULL UNIQUE,
    file_type VARCHAR(100) NOT NULL,
    file_size INTEGER NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_measurements_person_date ON measurements(person_id, measurement_date DESC);
CREATE INDEX IF NOT EXISTS idx_medical_events_person_date ON medical_events(person_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_visits_person_date ON visits(person_id, visit_date DESC);
CREATE INDEX IF NOT EXISTS idx_visits_type ON visits(visit_type);
CREATE INDEX IF NOT EXISTS idx_visits_injury_type ON visits(injury_type) WHERE injury_type IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_illnesses_person_date ON illnesses(person_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_illnesses_severity ON illnesses(severity) WHERE severity IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_measurement_attachments_measurement ON measurement_attachments(measurement_id);
CREATE INDEX IF NOT EXISTS idx_visit_attachments_visit ON visit_attachments(visit_id);
CREATE INDEX IF NOT EXISTS idx_person_attachments_person ON person_attachments(person_id);

-- Sessions and auth support
CREATE TABLE IF NOT EXISTS user_sessions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMP NOT NULL DEFAULT NOW(),
    user_agent TEXT,
    ip_address VARCHAR(45)
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    expires_at TIMESTAMP NOT NULL,
    used BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS login_attempts (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    success BOOLEAN NOT NULL,
    attempted_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Global instance settings (e.g. log_level for admin)
CREATE TABLE IF NOT EXISTS instance_settings (
    key VARCHAR(255) PRIMARY KEY,
    value TEXT NOT NULL
);
INSERT INTO instance_settings (key, value) VALUES ('log_level', 'info')
ON CONFLICT (key) DO NOTHING;

-- Audit (change history for visits/illnesses)
CREATE TABLE IF NOT EXISTS audit_events (
    id BIGSERIAL PRIMARY KEY,
    entity_type VARCHAR(50) NOT NULL CHECK (entity_type IN ('visit', 'illness')),
    entity_id INTEGER NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('created', 'updated', 'deleted')),
    changed_at TIMESTAMP NOT NULL DEFAULT NOW(),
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
CREATE INDEX IF NOT EXISTS idx_reset_tokens_token ON password_reset_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_reset_tokens_expires ON password_reset_tokens(expires_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_email_ip ON login_attempts(email, ip_address);
CREATE INDEX IF NOT EXISTS idx_login_attempts_attempted ON login_attempts(attempted_at);
CREATE INDEX IF NOT EXISTS idx_audit_events_entity ON audit_events (entity_type, entity_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_user ON audit_events (user_id, changed_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_events_changed_at ON audit_events (changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_changes_gin ON audit_events USING GIN (changes);

-- Triggers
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
