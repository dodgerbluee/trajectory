import { beforeAll, describe, expect, it, vi } from 'vitest';
import { pool } from '../../db/connection.js';
import { today } from '../../features/shared/service/records.js';
import { createScene } from '../../test/helpers.js';

let scene: Awaited<ReturnType<typeof createScene>>;
beforeAll(async () => {
  scene = await createScene();
});

const post = async (path: string, body: object, status = 201) =>
  (await scene.owner.post(path, { person_id: scene.personId, ...body }).expect(status)).body;
const wellness = { visit_date: '2024-05-01', visit_type: 'wellness' };

describe('visits', () => {
  it('give back everything that was saved', async () => {
    const input = {
      visit_date: '2024-05-01',
      visit_time: '09:30',
      visit_type: 'sick',
      location: 'Clinic',
      doctor_name: 'Dr. Lee',
      title: 'Check',
      weight_value: 40.25,
      weight_ounces: 4,
      weight_percentile: 51.5,
      height_value: 44,
      height_percentile: 60,
      head_circumference_value: 20.1,
      head_circumference_percentile: 40,
      bmi_value: 15.2,
      bmi_percentile: 55,
      blood_pressure: '98/62',
      heart_rate: 92,
      symptoms: 'Cough',
      temperature: 101.2,
      illness_start_date: '2024-04-29',
      end_date: '2024-05-04',
      injury_type: 'sprain',
      injury_location: 'left ankle',
      treatment: 'rest',
      vision_prescription: '20/20',
      vision_refraction: {
        od: { sphere: -1.25, cylinder: null, axis: 90 },
        os: { sphere: null, cylinder: null, axis: null },
        notes: 'mild',
      },
      ordered_glasses: true,
      ordered_contacts: false,
      dental_procedure_type: 'Filling',
      dental_notes: 'ok',
      cleaning_type: 'Regular',
      cavities_found: 2,
      cavities_filled: 1,
      xrays_taken: true,
      fluoride_treatment: false,
      sealants_applied: true,
      dental_procedures: [{ procedure: 'Filling', tooth_number: '3', location: null, notes: null }],
      vaccines_administered: ['MMR (1st)', 'DTaP, booster'],
      prescriptions: [{ medication: 'Amoxicillin', dosage: '5 ml', duration: '10 days', notes: 'with food' }],
      tags: ['school', 'winter, 2024'],
      notes: 'All good',
      illnesses: ['cold', 'flu'],
    };
    const { id } = (await post('/api/visits', input)).data;
    const read = await scene.owner.get(`/api/visits/${id}`).expect(200);
    expect(read.body.data).toMatchObject(input);
  });

  it('still read lists saved as comma-separated text by older versions', async () => {
    const { rows } = await pool.query(
      "INSERT INTO visits (person_id, visit_date, visit_type, vaccines_administered) VALUES ($1, '2023-01-01', 'wellness', 'MMR,Flu') RETURNING id",
      [scene.personId]
    );
    const read = await scene.owner.get(`/api/visits/${rows[0].id}`).expect(200);
    expect(read.body.data.vaccines_administered).toEqual(['MMR', 'Flu']);
  });

  it('change only the fields that are sent, and keep a history of it', async () => {
    const { id } = (await post('/api/visits', { ...wellness, notes: 'Room 1', location: 'Clinic', temperature: 99 })).data;
    const url = `/api/visits/${id}`;
    const updated = await scene.owner.put(url, { notes: 'Room 2', temperature: null }).expect(200);
    expect(updated.body.data).toMatchObject({ notes: 'Room 2', temperature: null, location: 'Clinic' });
    await scene.owner.put(url, { notes: 'Room 2' }).expect(200);
    await scene.owner.put(url, {}).expect(400);

    const history = await scene.owner.get(`${url}/history`).expect(200);
    expect(history.body.data.map((e: { action: string }) => e.action)).toEqual(['updated', 'created']);
    expect(history.body.data[0]).toMatchObject({
      user_name: scene.owner.username,
      changes: { notes: { before: 'Room 1', after: 'Room 2' }, temperature: { before: 99, after: null } },
    });
    await scene.owner.put(url, { person_id: scene.strangerPersonId, notes: 'x' }).expect(200);
    expect((await scene.owner.get(url)).body.data.person_id).toBe(scene.personId);
  });

  it('refuse an edit made from an old copy, even within the same second', async () => {
    const visit = (await post('/api/visits', wellness)).data;
    const edit = (notes: string) => scene.owner.put(`/api/visits/${visit.id}`, { notes, updated_at: visit.updated_at });
    const results = await Promise.all([edit('mine'), edit('yours')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it.each([
    ['an impossible date', { visit_date: '2024-02-30' }, 'visit_date'],
    ['an unknown type', { visit_type: 'x' }, 'visit_type'],
    ['a sick visit without an illness', { visit_type: 'sick' }, 'illnesses'],
    ['an injury without a type', { visit_type: 'injury' }, 'injury_type'],
    ['an end before the start', { end_date: '2024-04-01' }, 'end_date'],
    ['more cavities filled than found', { cavities_found: 1, cavities_filled: 2 }, 'cavities_filled'],
    ['half a heartbeat', { heart_rate: 90.5 }, 'heart_rate'],
    ['words for a number', { weight_value: '12abc' }, 'weight_value'],
    ['a prescription without a dose', { prescriptions: [{ medication: 'x' }] }, 'prescriptions'],
  ])('refuse %s', async (_name, change, field) => {
    const { error } = await post('/api/visits', { ...wellness, ...change }, 400);
    expect(error.field).toBe(field);
  });

  it('check an update against what is already saved', async () => {
    const { id } = (await post('/api/visits', { ...wellness, end_date: '2024-05-03' })).data;
    await scene.owner.put(`/api/visits/${id}`, { visit_date: '2024-05-10' }).expect(400);
  });

  it('can be booked ahead without an outcome', async () => {
    const { id } = (await post('/api/visits', { visit_date: '2999-01-01', visit_type: 'sick' })).data;
    const upcoming = await scene.owner.get('/api/visits?future_only=true').expect(200);
    expect(upcoming.body.data.map((v: { id: number }) => v.id)).toEqual([id]);
  });

  it('can add the matching illness in one go', async () => {
    const visit = (await post('/api/visits', {
      ...wellness,
      visit_type: 'sick',
      illnesses: ['strep', 'strep'],
      create_illness: true,
      illness_severity: 6,
    })).data;
    const list = await scene.owner.get('/api/illnesses?illness_type=strep').expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ visit_id: visit.id, start_date: '2024-05-01', severity: 6, illness_types: ['strep'] });
  });

  it('take their history with them when deleted', async () => {
    const { id } = (await post('/api/visits', { ...wellness, notes: 'secret' })).data;
    await scene.owner.put(`/api/visits/${id}`, { notes: 'x' }).expect(200);
    await scene.owner.del(`/api/visits/${id}`).expect(204);
    await scene.owner.get(`/api/visits/${id}`).expect(404);
    const { rows } = await pool.query("SELECT 1 FROM audit_events WHERE entity_type = 'visit' AND entity_id = $1", [id]);
    expect(rows).toEqual([]);
  });
});

describe('illnesses', () => {
  const flu = { start_date: '2024-01-10', illness_types: ['flu', 'cold', 'flu'] };

  it('save, change and keep a history', async () => {
    const illness = (await post('/api/illnesses', { ...flu, severity: 4 })).data;
    expect(illness.illness_types).toEqual(['cold', 'flu']);
    const url = `/api/illnesses/${illness.id}`;
    const updated = await scene.owner.put(url, { illness_types: ['rsv'], end_date: '2024-01-15' }).expect(200);
    expect(updated.body.data).toMatchObject({ illness_types: ['rsv'], end_date: '2024-01-15', severity: 4 });
    await scene.owner.put(url, { notes: 'x', updated_at: illness.updated_at }).expect(409);
    const history = await scene.owner.get(`${url}/history`).expect(200);
    expect(history.body.data).toHaveLength(1);
    await scene.owner.del(url).expect(204);
  });

  it('cannot end before they start or have no type', async () => {
    await post('/api/illnesses', { ...flu, end_date: '2024-01-01' }, 400);
    await post('/api/illnesses', { ...flu, illness_types: [] }, 400);
  });

  it("cannot be linked to another family's visit", async () => {
    const { rows } = await pool.query(
      "INSERT INTO visits (person_id, visit_date, visit_type) VALUES ($1, '2024-01-01', 'wellness') RETURNING id",
      [scene.strangerPersonId]
    );
    await post('/api/illnesses', { ...flu, visit_id: rows[0].id }, 404);
  });
});

describe('people', () => {
  it('can have their notes cleared, but not an avatar path set', async () => {
    const url = `/api/people/${scene.personId}`;
    await scene.owner.put(url, { notes: 'Allergic to nuts', avatar: '../../etc/passwd' }).expect(200);
    const res = await scene.owner.put(url, { notes: null }).expect(200);
    expect(res.body.data).toMatchObject({ notes: null, date_of_birth: '2020-03-01' });
    expect(res.body.data.avatar ?? '').not.toContain('passwd');
  });
});

describe('dates', () => {
  it('stay on the same day in every timezone', async () => {
    const { id } = (await post('/api/visits', wellness)).data;
    for (const zone of ['Europe/Berlin', 'Pacific/Auckland', 'America/Los_Angeles']) {
      vi.stubEnv('TZ', zone);
      expect((await scene.owner.get(`/api/visits/${id}`)).body.data.visit_date, zone).toBe('2024-05-01');
    }
    vi.unstubAllEnvs();
  });

  it('take today from the server timezone, not UTC', () => {
    vi.useFakeTimers({ now: new Date('2024-05-01T23:30:00Z') });
    vi.stubEnv('TZ', 'Europe/Berlin');
    expect(today()).toBe('2024-05-02');
    vi.stubEnv('TZ', 'America/New_York');
    expect(today()).toBe('2024-05-01');
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });
});

describe('dates before someone was born', () => {
  const person = (id = '') => `/api/people${id && `/${id}`}`;

  it('are refused for visits and illnesses, new or changed', async () => {
    await post('/api/visits', { ...wellness, visit_date: '2010-05-01' }, 400);
    await post('/api/illnesses', { start_date: '2010-05-01', illness_types: ['flu'] }, 400);
    const { data } = await post('/api/visits', wellness);
    const res = await scene.owner.put(`/api/visits/${data.id}`, { visit_date: '2010-05-01' }).expect(400);
    expect(res.body.error.message).toMatch(/before they were born/);
    await post('/api/visits', { ...wellness, visit_date: '2020-03-01' });
  });

  it('cannot come about by moving the birth date', async () => {
    const id = String(scene.personId);
    await post('/api/visits', wellness);
    await scene.owner.put(person(id), { date_of_birth: '2024-06-01' }).expect(400);
    await scene.owner.put(person(id), { date_of_birth: '2020-02-01' }).expect(200);
  });

  it('nobody is born in the future', async () => {
    const baby = { name: 'Baby', gender: 'male', date_of_birth: '2099-01-01' };
    await scene.owner.post(person(), baby).expect(400);
    await scene.viewer.post('/api/me/self-record', baby).expect(400);
    await scene.owner.post(person(), { ...baby, date_of_birth: today() }).expect(201);
  });
});
