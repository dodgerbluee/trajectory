import { expect, it } from 'vitest';
import { buildExportPage } from '../export-page.js';

const none = { visits: [], illnesses: [], measurements: [], medical_events: [], attachments: [] };
const ella = { id: 1, name: 'Ella <b>', date_of_birth: '2020-03-01', gender: 'female', avatar: null };

it('shows each visit under its person, in words, with links to its files', () => {
  const page = buildExportPage({
    ...none,
    exported_at: '2026-12-31T10:00:00.000Z',
    people: [ella, { ...ella, id: 2, name: 'Sam' }],
    visits: [
      {
        id: 7, person_id: 1, visit_date: '2024-05-01', visit_type: 'wellness', visit_time: '14:30:00',
        weight_value: '30.50', weight_ounces: 4, height_percentile: '62.00', temperature: null, xrays_taken: false,
        vaccines_administered: '["MMR","HPV"]',
        prescriptions: [{ medication: 'Amoxicillin', dosage: '400 mg', duration: '10 days' }],
        vision_refraction: { od: { sphere: -1.5, axis: null }, os: { sphere: null } },
        illnesses: ['hand_foot_mouth'],
      },
    ],
    illnesses: [{ id: 3, person_id: 1, start_date: '2024-02-01', illness_types: ['flu', 'other'], severity: 4 }],
    attachments: [{ belongs_to: 'visit', owner_id: 7, original_filename: 'x-ray.pdf', stored_filename: 'ab12.pdf' }],
  });
  const [, first, second] = page.split('<section');
  for (const text of [
    'Ella &lt;b&gt;', 'May 1, 2024, wellness visit', '30.5 lb 4 oz', '<dd>62</dd>', 'MMR, HPV', '14:30',
    'Medication: Amoxicillin, Dosage: 400 mg, Duration: 10 days', 'Right eye: Sphere: -1.5', 'Hand, foot and mouth',
    'X-rays taken</dt><dd>No', 'February 1, 2024, Flu, Other', '4 of 10', 'href="attachments/ab12.pdf">x-ray.pdf',
  ]) {
    expect(first).toContain(text);
  }
  expect(first).not.toMatch(/null|undefined|Left eye|Temperature|_/);
  expect(second).not.toContain('May 1');
});
