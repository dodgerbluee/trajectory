/**
 * Fills an empty database with a made-up family, for trying the app and for
 * screenshots. Refuses to run on a database that has any account.
 *
 *   npm run db:seed --prefix backend
 *   docker compose exec app node dist/scripts/seed-demo.js
 */

import { pool, transaction, type Queryable } from '../db/connection.js';
import { runMigrations } from '../db/migrations.js';
import { hashPassword } from '../features/auth/service/auth.js';
import { hasAnyUsers } from '../features/auth/service/registration.js';
import { parseIllnessFields, saveIllness } from '../features/illnesses/service/illnesses.js';
import { today } from '../features/shared/service/records.js';
import { parseVisitFields } from '../features/visits/service/visit-fields.js';
import { saveVisit } from '../features/visits/service/visits.js';
import { validateIllnessTypes } from '../middleware/validation.js';

const USERNAME = 'demo';
const PASSWORD = 'Demo-family-1';

/** Typical size by age in months: weight (lb), height (in), head (in). */
const GROWTH: [months: number, weight: number, height: number, head?: number][] = [
  [0, 7.6, 19.6, 13.6],
  [1, 9.6, 21.3, 14.5],
  [2, 11.8, 22.7, 15.2],
  [4, 15.0, 24.9, 16.2],
  [6, 17.2, 26.3, 16.9],
  [9, 19.8, 28.1, 17.6],
  [12, 21.6, 29.6, 18.0],
  [15, 23.3, 30.9, 18.3],
  [18, 24.6, 32.1, 18.5],
  [24, 27.6, 34.0, 18.9],
  [30, 29.7, 35.8],
  [36, 31.7, 37.4],
  [48, 36.0, 40.2],
  [60, 40.6, 42.9],
  [72, 45.6, 45.4],
  [84, 51.0, 47.8],
  [96, 57.0, 50.2],
  [108, 64.0, 52.4],
];

const VACCINES: Record<number, string[]> = {
  0: ['Hepatitis B (1st dose)'],
  2: ['DTaP (1st)', 'IPV (1st)', 'Hib (1st)', 'PCV (1st)', 'Rotavirus (1st)'],
  4: ['DTaP (2nd)', 'IPV (2nd)', 'Hib (2nd)', 'PCV (2nd)', 'Rotavirus (2nd)'],
  6: ['DTaP (3rd)', 'Hepatitis B (3rd)', 'Influenza'],
  12: ['MMR (1st)', 'Varicella (1st)', 'Hepatitis A (1st)'],
  15: ['DTaP (4th)', 'Hib (4th)'],
  18: ['Hepatitis A (2nd)'],
  48: ['DTaP (5th)', 'IPV (4th)', 'MMR (2nd)', 'Varicella (2nd)'],
};

interface Child {
  name: string;
  gender: 'male' | 'female';
  ageMonths: number;
  /** How far from typical, in standard deviations. */
  build: { weight: number; height: number; head: number };
}

const CHILDREN: Child[] = [
  { name: 'Ella', gender: 'female', ageMonths: 112, build: { weight: 0.2, height: 0.7, head: 0.1 } },
  { name: 'Miguel', gender: 'male', ageMonths: 77, build: { weight: 0.6, height: 0.1, head: 0.5 } },
  { name: 'Charlie', gender: 'male', ageMonths: 32, build: { weight: -0.5, height: -0.3, head: -0.2 } },
  { name: 'Nora', gender: 'female', ageMonths: 7, build: { weight: 0.1, height: 0.4, head: 0.3 } },
];

/** The day `months` and `days` from `date`. */
function shift(date: string, months: number, days = 0): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, 28) + days)).toISOString().slice(0, 10);
}

function percentile(z: number): number {
  const p = 1 / (1 + Math.exp(-1.702 * z));
  return Math.round(p * 1000) / 10;
}

const round = (n: number) => Math.round(n * 10) / 10;

async function seedChild(db: Queryable, familyId: number, child: Child): Promise<void> {
  const now = today();
  const born = shift(now, -child.ageMonths, -9);
  const size = (weight: number, height: number, head: number | undefined, wobble: number) => {
    const z = { weight: child.build.weight + wobble, height: child.build.height - wobble / 2, head: child.build.head };
    return {
      weight_value: round(weight * (1 + 0.13 * z.weight)),
      weight_percentile: percentile(z.weight),
      height_value: round(height * (1 + 0.04 * z.height)),
      height_percentile: percentile(z.height),
      ...(head ? { head_circumference_value: round(head * (1 + 0.025 * z.head)), head_circumference_percentile: percentile(z.head) } : {}),
    };
  };

  const birth = size(GROWTH[0][1], GROWTH[0][2], undefined, 0);
  const person = await db.query<{ id: number }>(
    `INSERT INTO people (family_id, name, gender, date_of_birth, birth_weight, birth_weight_ounces, birth_height)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      familyId,
      child.name,
      child.gender,
      born,
      Math.floor(birth.weight_value),
      Math.round((birth.weight_value % 1) * 15),
      birth.height_value,
    ]
  );
  const personId = person.rows[0].id;
  const visit = ({ illnesses, ...body }: Record<string, unknown>) =>
    saveVisit(db, personId, parseVisitFields(body, { creating: true }), validateIllnessTypes(illnesses, 'illnesses'));
  const illness = (body: Record<string, unknown>) =>
    saveIllness(db, personId, parseIllnessFields(body, { creating: true }));

  for (const [i, [months, weight, height, head]] of GROWTH.entries()) {
    const date = shift(born, months, 3);
    if (date > now) break;
    await visit({
      visit_date: date,
      visit_type: 'wellness',
      title: months === 0 ? 'Newborn checkup' : months < 24 ? `${months} month checkup` : `${months / 12} year checkup`,
      location: 'Maple Street Pediatrics',
      doctor_name: 'Dr. Osei',
      ...size(weight, height, head, [0, 0.1, -0.08, 0.05, -0.05][i % 5]),
      ...(months >= 36 ? { blood_pressure: `${88 + months / 12}/${54 + (i % 4)}`, heart_rate: 104 - Math.round(months / 6) } : {}),
      vaccines_administered: VACCINES[months] ?? (months >= 24 && months % 12 === 0 ? ['Influenza'] : []),
      notes: 'Growing well. No concerns.',
    });
  }

  for (let months = 36; months < child.ageMonths; months += 6) {
    const filled = months === 78;
    await visit({
      visit_date: shift(born, months, 40),
      visit_type: 'dental',
      title: 'Cleaning',
      location: 'Bright Dental',
      doctor_name: 'Dr. Lindqvist',
      cleaning_type: 'Regular',
      cavities_found: filled ? 1 : 0,
      cavities_filled: filled ? 1 : 0,
      xrays_taken: months % 12 === 0,
      fluoride_treatment: true,
      notes: filled ? 'One small cavity on a baby molar, filled.' : 'No cavities.',
    });
  }

  for (let months = 48; months < child.ageMonths; months += 12) {
    const glasses = child.name === 'Ella' && months >= 96;
    await visit({
      visit_date: shift(born, months, 75),
      visit_type: 'vision',
      title: 'Eye exam',
      location: 'Lakeside Optometry',
      doctor_name: 'Dr. Haddad',
      vision_prescription: glasses ? 'Mild nearsightedness' : '20/20',
      ...(glasses ? { vision_refraction: { od: { sphere: -0.75 }, os: { sphere: -0.5 } } } : {}),
      ordered_glasses: glasses,
      notes: glasses ? 'Glasses for the board at school.' : 'Sees well.',
    });
  }

  const sick: [monthsAgo: number, days: number, type: string, temperature: number | null, severity: number, symptoms: string, seen: boolean][] = [
    [1, 5, 'cold', null, 3, 'Runny nose and cough', false],
    [4, 6, 'ear_infection', 101.4, 5, 'Ear pain, woke up twice at night', true],
    [9, 4, 'stomach_bug', 100.6, 6, 'Vomiting, then tired for two days', false],
    [13, 7, 'flu', 103.1, 8, 'High fever, aches, no appetite', true],
    [20, 8, 'strep', 102.2, 6, 'Sore throat, trouble swallowing', true],
    [26, 5, 'hand_foot_mouth', 100.9, 4, 'Spots on hands and around the mouth', false],
    [37, 6, 'croup', 101.0, 6, 'Barking cough at night', true],
  ];
  const offset = CHILDREN.indexOf(child);
  for (const [monthsAgo, days, type, temperature, severity, symptoms, seen] of sick.filter((_, i) => (i + offset) % 4 !== 0)) {
    const start = shift(now, -monthsAgo, -3 * offset);
    if (start < shift(born, 2)) continue;
    const shared = { end_date: shift(start, 0, days), temperature, symptoms };
    const saved = seen
      ? await visit({
          ...shared,
          visit_date: shift(start, 0, 1),
          visit_type: 'sick',
          illness_start_date: start,
          location: 'Maple Street Pediatrics',
          doctor_name: 'Dr. Osei',
          illnesses: [type],
          prescriptions: ['strep', 'ear_infection'].includes(type)
            ? [{ medication: 'Amoxicillin', dosage: '5 ml twice a day', duration: '10 days' }]
            : [],
        })
      : null;
    await illness({ ...shared, start_date: start, severity, illness_types: [type], visit_id: saved?.id ?? null });
  }

  if (child.name === 'Miguel') {
    await illness({ start_date: shift(now, 0, -2), severity: 4, temperature: 100.8, illness_types: ['cold'], symptoms: 'Stuffy nose, low fever' });
    await visit({
      visit_date: shift(now, -6),
      visit_type: 'injury',
      title: 'Fell off the climbing frame',
      injury_type: 'fracture',
      injury_location: 'left wrist',
      treatment: 'Cast for four weeks',
      location: 'City Urgent Care',
      doctor_name: 'Dr. Park',
    });
  }
  if (child.name === 'Ella') {
    await visit({ visit_date: shift(now, 0, 12), visit_time: '15:30', visit_type: 'dental', title: 'Cleaning', location: 'Bright Dental' });
  }
  if (child.name === 'Nora') {
    await visit({ visit_date: shift(now, 2), visit_time: '09:15', visit_type: 'wellness', title: '9 month checkup', location: 'Maple Street Pediatrics', doctor_name: 'Dr. Osei' });
  }
}

try {
  await runMigrations();
  if (await hasAnyUsers()) throw new Error('This database already has accounts. The demo needs an empty one.');
  const passwordHash = await hashPassword(PASSWORD);
  await transaction(async (db) => {
    const user = await db.query<{ id: number }>(
      'INSERT INTO users (username, password_hash, is_instance_admin, onboarding_completed, self_record_prompt_dismissed) VALUES ($1, $2, TRUE, TRUE, TRUE) RETURNING id',
      [USERNAME, passwordHash]
    );
    const family = await db.query<{ id: number }>("INSERT INTO families (name) VALUES ('The Rivera family') RETURNING id");
    await db.query("INSERT INTO family_members (family_id, user_id, role) VALUES ($1, $2, 'owner')", [
      family.rows[0].id,
      user.rows[0].id,
    ]);
    for (const child of CHILDREN) await seedChild(db, family.rows[0].id, child);
  });
  console.log(`Demo family added. Sign in as ${USERNAME} with the password ${PASSWORD}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
