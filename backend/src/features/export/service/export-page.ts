/**
 * The page in an export that people can read without Trajectory: each person with
 * their visits, illnesses and files. It works offline, from the unpacked ZIP.
 *
 * Every filled-in column is shown, so a new one can't be forgotten here.
 */

export type ExportRow = Record<string, unknown>;

export interface ExportData {
  exported_at: string;
  people: ExportRow[];
  visits: ExportRow[];
  illnesses: ExportRow[];
  measurements: ExportRow[];
  medical_events: ExportRow[];
  attachments: ExportRow[];
}

/** Shown in a heading or a link instead, or of no use to a reader. */
const HIDDEN = new Set([
  'id', 'person_id', 'family_id', 'user_id', 'visit_id', 'name', 'avatar', 'created_at', 'updated_at',
  'birth_weight_ounces', 'weight_ounces', // shown with the pounds
  'visit_date', 'visit_type', 'measurement_date', 'start_date', 'illness_types', 'event_type',
]);

const LABELS: Record<string, string> = {
  date_of_birth: 'Born',
  gender: 'Sex',
  birth_height: 'Birth length',
  visit_time: 'Time',
  doctor_name: 'Doctor',
  weight_value: 'Weight',
  height_value: 'Height',
  head_circumference_value: 'Head size',
  head_circumference_percentile: 'Head size percentile',
  bmi_value: 'BMI',
  bmi_percentile: 'BMI percentile',
  vision_refraction: 'Glasses prescription',
  vaccines_administered: 'Vaccines',
  xrays_taken: 'X-rays taken',
  od: 'Right eye',
  os: 'Left eye',
};

const UNITS: Record<string, string> = {
  birth_height: ' in',
  height_value: ' in',
  head_circumference_value: ' in',
  temperature: '°F',
  heart_rate: ' bpm',
  severity: ' of 10',
};

const WORDS: Record<string, string> = {
  covid: 'COVID',
  rsv: 'RSV',
  strep: 'Strep throat',
  hand_foot_mouth: 'Hand, foot and mouth',
};

const escape = (text: unknown) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "stomach_bug" → "Stomach bug" */
const words = (name: string) => WORDS[name] ?? name.charAt(0).toUpperCase() + name.slice(1).replace(/_/g, ' ');

function formatDate(day: string): string {
  const date = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

/** Lists are stored as JSON text. */
function unpack(value: unknown): unknown {
  if (typeof value !== 'string' || !/^[[{]/.test(value)) return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/** Plain text, or '' when there is nothing to show. */
function format(name: string, stored: unknown): string {
  const value = unpack(stored);
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    const items = value.map((item) => format(name === 'illnesses' ? 'illness' : '', item)).filter(Boolean);
    return items.join(value.some((item) => typeof item === 'object') ? '\n' : ', ');
  }
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, item]) => [LABELS[key] ?? words(key), format(key, item)])
      .filter(([, text]) => text)
      .map(([label, text]) => `${label}: ${text}`)
      .join(', ');
  }
  const text = String(value as string | number);
  if (name in UNITS) return `${Number(text)}${UNITS[name]}`;
  if (name.endsWith('_percentile') || name === 'bmi_value') return String(Number(text));
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return formatDate(text);
  if (name === 'visit_time') return text.slice(0, 5);
  return ['illness', 'gender', 'injury_type', 'cleaning_type', 'dental_procedure_type'].includes(name) ? words(text) : text;
}

const OUNCES: Record<string, string> = { birth_weight: 'birth_weight_ounces', weight_value: 'weight_ounces' };

/** "7 lb 8 oz" */
function formatWeight(pounds: unknown, ounces: unknown): string {
  return [pounds == null ? '' : `${Number(pounds)} lb`, ounces ? `${Number(ounces)} oz` : ''].filter(Boolean).join(' ');
}

function details(row: ExportRow): string {
  const items = Object.entries(row)
    .filter(([name]) => !HIDDEN.has(name))
    .map(([name, value]) => [
      LABELS[name] ?? words(name),
      name in OUNCES ? formatWeight(value, row[OUNCES[name]]) : format(name, value),
    ])
    .filter(([, text]) => text)
    .map(([label, text]) => `<dt>${escape(label)}</dt><dd>${escape(text)}</dd>`);
  return items.length > 0 ? `<dl>${items.join('')}</dl>` : '';
}

function fileLinks(files: ExportRow[]): string {
  if (files.length === 0) return '';
  const links = files.map(
    (file) => `<li><a href="attachments/${encodeURIComponent(String(file.stored_filename))}">${escape(file.original_filename)}</a></li>`
  );
  return `<p>Files</p><ul>${links.join('')}</ul>`;
}

const STYLE = `
body { max-width: 46rem; margin: 2rem auto; padding: 0 1rem; font: 16px/1.5 system-ui, sans-serif; color: #1a1c1f; }
section { margin-top: 3rem; border-top: 2px solid #1a1c1f; }
article { margin: 1.25rem 0; padding-top: 1rem; border-top: 1px solid #ddd; break-inside: avoid; }
h4, article p { margin: 0 0 .25rem; }
dl { display: grid; grid-template-columns: minmax(7rem, 11rem) 1fr; gap: .15rem 1rem; margin: 0; }
dt { color: #5d6167; }
dd { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
ul { margin: 0; padding-left: 1.25rem; }
img { width: 6rem; border-radius: 50%; }`;

export function buildExportPage(data: ExportData): string {
  const filesOf = (kind: string, id: unknown) =>
    data.attachments.filter((file) => file.belongs_to === kind && file.owner_id === id);

  const list = (title: string, rows: ExportRow[], heading: (row: ExportRow) => string, kind?: string) =>
    rows.length === 0
      ? ''
      : `<h3>${title} (${rows.length})</h3>` +
        rows
          .map((row) => `<article><h4>${escape(heading(row))}</h4>${details(row)}${kind ? fileLinks(filesOf(kind, row.id)) : ''}</article>`)
          .join('');

  const people = data.people.map((person) => {
    const own = (rows: ExportRow[]) => rows.filter((row) => row.person_id === person.id);
    const on = (row: ExportRow, field: string) => formatDate(String(row[field]));
    return `<section id="person-${escape(person.id)}"><h2>${escape(person.name)}</h2>
${person.avatar ? `<img src="avatars/${encodeURIComponent(String(person.avatar))}" alt="">` : ''}
${details(person)}${fileLinks(filesOf('person', person.id))}
${list('Visits', own(data.visits), (v) => `${on(v, 'visit_date')}, ${words(String(v.visit_type)).toLowerCase()} visit`, 'visit')}
${list('Illnesses', own(data.illnesses), (i) => `${on(i, 'start_date')}, ${format('illnesses', i.illness_types) || 'illness'}`)}
${list('Other measurements', own(data.measurements), (m) => on(m, 'measurement_date'), 'measurement')}
${list('Other events', own(data.medical_events), (e) => `${on(e, 'start_date')}, ${words(String(e.event_type)).toLowerCase()}`)}
</section>`;
  });

  const contents = data.people.map((p) => `<li><a href="#person-${escape(p.id)}">${escape(p.name)}</a></li>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Trajectory export</title>
<style>${STYLE}</style>
</head>
<body>
<h1>Trajectory export</h1>
<p>Saved ${formatDate(data.exported_at)}. Weights are in pounds and ounces, lengths in inches, temperatures in °F. Unpack the whole ZIP so the links to files work.</p>
<ul>${contents}</ul>
${people.join('\n')}
</body>
</html>`;
}
