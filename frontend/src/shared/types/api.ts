/**
 * API types matching backend response shapes
 */

// ============================================================================
// Base Types
// ============================================================================

export interface ApiResponse<T> {
  data: T;
}

export type FamilyRole = 'owner' | 'parent' | 'read_only';

export interface Family {
  id: number;
  name: string;
  role?: FamilyRole;
}

export interface FamilyMember {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar: string | null;
  email: string | null;
  role: string;
}

export interface FamilyInvite {
  id: number;
  role: string;
  expires_at: string;
  created_at: string;
  created_by?: number;
}

export interface CreateInviteResponse {
  id: number;
  token: string;
  role: string;
  expires_at: string;
  created_at: string;
}

export interface ApiError {
  error: {
    message: string;
    type: string;
    statusCode: number;
    field?: string;
  };
}

// ============================================================================
// Accounts
// ============================================================================

export interface User {
  id: number;
  email: string | null;
  username: string;
  /** What to call them. The username when they gave none. */
  displayName?: string | null;
  avatar?: string | null;
  /** False for someone who can only sign in with single sign-on. */
  hasPassword?: boolean;
  /** The single sign-on providers they connected. */
  ssoConnections?: SsoConnection[];
  createdAt?: string;
  isInstanceAdmin?: boolean;
  onboardingCompleted?: boolean;
  /** Whether the user is also a person in the family. */
  hasSelfRecord?: boolean;
  /** Whether they have answered the first sign-in question about adding themselves. */
  selfRecordPromptDismissed?: boolean;
}

export interface UserPreferences {
  theme: string;
  date_format: string;
  /** null until the person picks one. */
  accent: string | null;
  /** null until the person picks. */
  units: string | null;
  /** Has the contributor badge. */
  contributor: boolean;
}

export interface SsoProvider {
  name: string;
  displayName: string;
}

/** One provider that someone connected to their account. */
export interface SsoConnection {
  id: number;
  /** The `name` of the provider. */
  provider: string;
  displayName: string;
  /** False while an administrator has turned the provider off. */
  enabled: boolean;
  /** Null for connections from before this was recorded. */
  connectedAt: string | null;
  lastUsedAt: string | null;
}

// ============================================================================
// Admin Types
// ============================================================================

export type AdminLogLevel = 'info' | 'debug';

export interface AdminConfig {
  log_level: AdminLogLevel;
  /** Whether anyone who can reach the server can create an account. */
  registration_open: boolean;
  /** Where providers send people back to. */
  sso_callback_url: string;
}

/** What deleting an account takes along. */
export interface Deletion {
  /** Nobody else is in these, so they go with everything in them. */
  families: { id: number; name: string; people: number }[];
  /** These stay and get another owner. */
  handedOver: { id: number; name: string; owner: string }[];
  /** Nobody could take these over, so the account can't be deleted yet. */
  stuck: { id: number; name: string }[];
  /** Their own record goes from a family that stays. */
  ownRecord: boolean;
}

export interface OAuthProviderConfig {
  id: number;
  name: string;
  displayName: string;
  providerType: 'authentik' | 'generic_oidc';
  clientId: string;
  issuerUrl: string;
  scopes: string;
  autoRegister: boolean;
  enabled: boolean;
  hasClientSecret: boolean;
}

/** What removing a provider means for people. */
export interface OAuthProviderRemoval {
  connected: number;
  /** Those of them with no other way to sign in. */
  stranded: number;
}

export interface OAuthProviderInput
  extends Omit<OAuthProviderConfig, 'id' | 'name' | 'providerType' | 'hasClientSecret'> {
  /** Left out to keep the saved one. */
  clientSecret?: string;
  /** Your own, to add a provider, change its address or client, or turn it on. */
  currentPassword?: string;
}

export interface AdminUser {
  id: number;
  email: string | null;
  username: string;
  display_name: string | null;
  avatar: string | null;
  is_instance_admin: boolean;
  disabled: boolean;
  has_password: boolean;
  sso_connections: SsoConnection[];
  created_at: string;
  last_login_at: string | null;
}

export interface AdminUserDetail extends AdminUser {
  total_kids: number;
  total_visits: number;
  total_illnesses: number;
}

export interface AdminUserInput {
  username: string;
  display_name: string;
  email: string;
  /** Left out to keep the one they have. */
  password?: string;
  is_instance_admin: boolean;
  disabled?: boolean;
  /** Your own, to change your username, email or password, set someone's password or make them an administrator. */
  currentPassword?: string;
}

export interface AdminLogEntry {
  timestamp: string;
  level: 'ERROR' | 'WARN' | 'INFO' | 'DEBUG';
  message: string;
  user?: string;
  error?: { name: string; message: string; stack?: string; statusCode?: number };
  request?: { method: string; path: string; params?: Record<string, unknown>; query?: Record<string, unknown>; ip?: string };
}

export interface AdminLogsResponse {
  entries: AdminLogEntry[];
  total: number;
  limit: number;
  offset: number;
}

// ============================================================================
// Domain Types
// ============================================================================

export type Gender = 'male' | 'female';

export interface Person {
  id: number;
  family_id: number;
  /** The account this person signs in with, if they have one. */
  user_id: number | null;
  name: string;
  date_of_birth: string; // YYYY-MM-DD
  gender: Gender;
  avatar: string | null;
  notes: string | null;
  due_date: string | null; // YYYY-MM-DD
  birth_weight: number | null;
  birth_weight_ounces: number | null;
  birth_height: number | null;
  created_at: string;
  updated_at: string;
}

export interface CreatePersonInput {
  family_id?: number;
  name: string;
  date_of_birth: string;
  gender: Gender;
  notes?: string | null;
  due_date?: string | null;
  birth_weight?: number | null;
  birth_weight_ounces?: number | null;
  birth_height?: number | null;
}

/** Setting family_id moves the person to another family the user can edit. */
export type UpdatePersonInput = Partial<CreatePersonInput>;

// ============================================================================
// Visits (Unified wellness and sick visits)
// ============================================================================

export type VisitType = 'wellness' | 'sick' | 'injury' | 'vision' | 'dental';

export type IllnessType =
  | 'flu'
  | 'strep'
  | 'rsv'
  | 'covid'
  | 'cold'
  | 'stomach_bug'
  | 'ear_infection'
  | 'hand_foot_mouth'
  | 'croup'
  | 'pink_eye'
  | 'other';

export interface Prescription {
  medication: string;
  dosage: string;
  duration: string;
  notes?: string;
}

export type EyeRefraction = {
  sphere: number | null;
  cylinder: number | null;
  axis: number | null;
};

type VisionRefraction = {
  od: EyeRefraction;
  os: EyeRefraction;
  notes?: string;
};

type DentalProcedure = {
  procedure: string;
  tooth_number?: string | null;
  location?: string | null;
  notes?: string | null;
};

export interface Visit {
  id: number;
  person_id: number;
  visit_date: string;
  visit_time: string | null; // HH:MM
  visit_type: VisitType;
  location: string | null;
  doctor_name: string | null;
  title: string | null;

  // Measurements
  weight_value: number | null;
  weight_ounces: number | null;
  weight_percentile: number | null;
  height_value: number | null;
  height_percentile: number | null;
  head_circumference_value: number | null;
  head_circumference_percentile: number | null;
  bmi_value: number | null;
  bmi_percentile: number | null;
  blood_pressure: string | null;
  heart_rate: number | null;

  // Sick visit
  illness_type: IllnessType | null;
  illnesses?: IllnessType[] | null;
  symptoms: string | null;
  temperature: number | null;
  illness_start_date: string | null;
  end_date: string | null;

  // Injury visit
  injury_type: string | null;
  injury_location: string | null;
  treatment: string | null;

  // Vision visit
  vision_prescription: string | null;
  vision_refraction?: VisionRefraction | null;
  ordered_glasses: boolean | null;
  ordered_contacts: boolean | null;
  needs_glasses: boolean | null;

  // Dental visit
  dental_procedure_type: string | null;
  dental_notes: string | null;
  cleaning_type: string | null;
  cavities_found: number | null;
  cavities_filled: number | null;
  xrays_taken: boolean | null;
  fluoride_treatment: boolean | null;
  sealants_applied: boolean | null;
  next_appointment_date: string | null;
  dental_procedures?: DentalProcedure[] | null;

  // Medical
  vaccines_administered: string[] | null;
  prescriptions: Prescription[] | null;

  tags: string[] | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  // Present on list responses; absent on single-row fetches.
  has_attachments?: boolean;
}

export interface CreateVisitInput {
  person_id: number;
  visit_date: string;
  visit_time?: string | null; // HH:MM
  visit_type: VisitType;
  location?: string | null;
  doctor_name?: string | null;
  title?: string | null;

  weight_value?: number | null;
  weight_ounces?: number | null;
  weight_percentile?: number | null;
  height_value?: number | null;
  height_percentile?: number | null;
  head_circumference_value?: number | null;
  head_circumference_percentile?: number | null;
  bmi_value?: number | null;
  bmi_percentile?: number | null;
  blood_pressure?: string | null;
  heart_rate?: number | null;

  illnesses?: IllnessType[] | null;
  symptoms?: string | null;
  temperature?: number | null;
  illness_start_date?: string | null;
  end_date?: string | null;

  // Injury visit fields
  injury_type?: string | null;
  injury_location?: string | null;
  treatment?: string | null;

  // Vision visit fields
  vision_prescription?: string | null;
  vision_refraction?: VisionRefraction | null;
  ordered_glasses?: boolean | null;
  ordered_contacts?: boolean | null;
  needs_glasses?: boolean | null;

  // Dental visit fields
  dental_procedure_type?: string | null;
  dental_notes?: string | null;
  cleaning_type?: string | null;
  cavities_found?: number | null;
  cavities_filled?: number | null;
  xrays_taken?: boolean | null;
  fluoride_treatment?: boolean | null;
  sealants_applied?: boolean | null;
  next_appointment_date?: string | null;
  dental_procedures?: DentalProcedure[] | null;

  vaccines_administered?: string[] | null;
  prescriptions?: Prescription[] | null;

  tags?: string[] | null;
  notes?: string | null;
  create_illness?: boolean; // Auto-create illness entry from sick visit
  illness_severity?: number | null; // Severity (1-10) for illness entry when create_illness is true
}

export type UpdateVisitInput = Partial<
  Omit<CreateVisitInput, 'person_id' | 'create_illness' | 'illness_severity'>
> & {
  /** The one that was loaded. If the record changed since, the server refuses to overwrite it. */
  updated_at?: string;
};

export interface VisitAttachment {
  id: number;
  visit_id: number;
  original_filename: string;
  file_type: string;
  file_size: number;
  created_at: string;
}

export interface PersonAttachment {
  id: number;
  person_id: number;
  document_type: string;
  original_filename: string;
  file_type: string;
  file_size: number;
  created_at: string;
}

// ============================================================================
// Illnesses (Standalone illness tracking)
// ============================================================================

export interface Illness {
  id: number;
  person_id: number;
  illness_types: IllnessType[];
  start_date: string;
  end_date: string | null;
  symptoms: string | null;
  temperature: number | null;
  severity: number | null; // 1-10 scale
  visit_id: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateIllnessInput {
  person_id: number;
  illness_types: IllnessType[];
  start_date: string;
  end_date?: string | null;
  symptoms?: string | null;
  temperature?: number | null;
  severity?: number | null; // 1-10 scale
  visit_id?: number | null;
  notes?: string | null;
}

export type UpdateIllnessInput = Partial<Omit<CreateIllnessInput, 'person_id'>> & {
  /** The one that was loaded. If the record changed since, the server refuses to overwrite it. */
  updated_at?: string;
};

// ============================================================================
// Audit History
// ============================================================================

export interface AuditHistoryEvent {
  id: number;
  entity_type: 'visit' | 'illness' | 'person';
  entity_id: number;
  user_id: number | null;
  user_name: string | null;
  user_email: string | null;
  action: 'created' | 'updated' | 'deleted' | 'moved';
  changed_at: string;
  changes: Record<string, { before: unknown; after: unknown }>;
  summary: string | null;
}
