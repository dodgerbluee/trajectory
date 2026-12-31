import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DropdownMenu, IconButton } from '@radix-ui/themes';
import { LuEllipsis, LuPencil } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { ChangeHistory } from '@features/documents';
import { PersonAvatar } from '@features/people/components';
import { LinkButton } from '@shared/components/Button';
import ConfirmDialog from '@shared/components/ConfirmDialog';
import { DetailSection, Facts } from '@shared/components/DetailSection';
import ErrorMessage from '@shared/components/ErrorMessage';
import FileList from '@shared/components/FileList';
import FileUpload from '@shared/components/FileUpload';
import NotFoundMessage from '@shared/components/NotFoundMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import PercentileBar from '@shared/components/charts/PercentileBar';
import VisitTypeChip, { VisitTypeIcon } from '@shared/components/VisitTypeChip';
import { useArrivalProblem, useNotify } from '@shared/hooks';
import { errorMessage, visitsApi } from '@lib/api';
import { downloadIcs, getGoogleCalendarAddEventUrl } from '@lib/calendar-export';
import { formatTime } from '@lib/date-utils';
import {
  formatDay,
  formatHeight,
  growthAt,
  formatPower,
  formatWeight,
  illnessDays,
  illnessTitle,
  isSickNow,
  isUpcoming,
  lowerFirst,
  needsResults,
  visitTitle,
  visitTypeLabel,
} from '@lib/health';
import { formatShortLength, formatTemperature } from '@lib/units';
import type { EyeRefraction, Person, Visit } from '@shared/types/api';
import { useVisitDetail } from '../hooks/useVisitDetail';
import ui from '@shared/styles/ui.module.css';
import detail from '@shared/styles/detail.module.css';
import styles from './VisitDetailPage.module.css';

function VisitDetailPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { canEditRecords } = useFamilyPermissions();
  const { illnesses } = useHealthData();
  const { visit, person, attachments, history, loading, error, reload, reloadFiles } = useVisitDetail(id);
  const [notify, notice] = useNotify();
  const [deleting, setDeleting] = useState(false);
  useArrivalProblem(notify);
  const [busy, setBusy] = useState(false);

  if (loading) return <PageSkeleton cards={2} />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (!visit || !person) return <NotFoundMessage>We couldn’t find this visit.</NotFoundMessage>;
  const canEdit = canEditRecords(person);

  const title = visitTitle(visit);
  const upcoming = isUpcoming(visit);
  const illness = illnesses.find((i) => i.visit_id === visit.id);

  const event = {
    title: `${person.name}, ${lowerFirst(title)}`,
    date: visit.visit_date.split('T')[0],
    time: visit.visit_time,
    location: visit.location,
  };

  const remove = async () => {
    setBusy(true);
    try {
      await visitsApi.delete(visit.id);
      navigate(`/people/${person.id}?tab=visits`, { replace: true });
    } catch (err) {
      notify(errorMessage(err, 'Could not delete the visit'), 'error');
      setBusy(false);
      setDeleting(false);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader
        back={{ to: '/visits', label: 'Visits' }}
        media={
          <PersonAvatar avatar={person.avatar} gender={person.gender} alt="" className={ui.avatarLg} />
        }
        title={title}
        note={
          upcoming ? (
            <span className={ui.badge}>Upcoming</span>
          ) : (
            needsResults(visit) && <span className={`${ui.badge} ${ui.badgeDue}`}>Needs results</span>
          )
        }
        subtitle={
          <span className={detail.meta}>
            <span className={detail.metaItem}>
              <VisitTypeIcon type={visit.visit_type} />
              {visitTypeLabel(visit.visit_type)} visit
            </span>
            <span className={detail.metaItem}>
              <Link to={`/people/${person.id}`}>{person.name}</Link>
            </span>
            <span>
              {formatDay(visit.visit_date)}
              {visit.visit_time && ` at ${formatTime(visit.visit_time)}`}
            </span>
          </span>
        }
        actions={
          <>
            {canEdit && (
              <LinkButton to={`/visits/${visit.id}/edit`} variant="secondary">
                <LuPencil aria-hidden="true" />
                Edit
              </LinkButton>
            )}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                <IconButton variant="soft" color="gray" highContrast aria-label="More">
                  <LuEllipsis aria-hidden="true" />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content variant="soft" align="end">
                <DropdownMenu.Item
                  onSelect={() =>
                    downloadIcs(
                      [{ ...event, uid: `visit-${visit.id}@trajectory` }],
                      `${event.title.replace(/[^\w]+/g, '-')}.ics`
                    )
                  }
                >
                  Add to device calendar
                </DropdownMenu.Item>
                <DropdownMenu.Item asChild>
                  <a href={getGoogleCalendarAddEventUrl(event)} target="_blank" rel="noopener noreferrer">
                    Add to Google Calendar
                  </a>
                </DropdownMenu.Item>
                {canEdit && (
                  <>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item color="red" onSelect={() => setDeleting(true)}>
                      Delete visit
                    </DropdownMenu.Item>
                  </>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </>
        }
      />

      <div className={detail.columns}>
        <div className={detail.column}>
          {upcoming ? (
            <p className={ui.empty}>
              {canEdit
                ? 'After the appointment, press Edit to add how it went.'
                : 'Nothing recorded yet.'}
            </p>
          ) : (
            <>
              {(visit.visit_type === 'sick' || visit.temperature != null) && (
                <DetailSection
                  title="Illness"
                  action={
                    illness && (
                      <Link to={`/illnesses/${illness.id}`} className={ui.link}>
                        Open illness
                      </Link>
                    )
                  }
                >
                  <dl className={detail.stats}>
                    {visit.temperature != null && (
                      <div>
                        <dt>Temperature</dt>
                        <dd>{formatTemperature(visit.temperature)}</dd>
                      </div>
                    )}
                    {illness && isSickNow(illness) && (
                      <div>
                        <dt>Day</dt>
                        <dd>{illnessDays(illness)}</dd>
                      </div>
                    )}
                    {illness?.severity != null && (
                      <div>
                        <dt>Severity</dt>
                        <dd>{illness.severity} of 10</dd>
                      </div>
                    )}
                  </dl>
                  <Facts
                    facts={[
                      ['Illness', visit.illnesses?.length ? illnessTitle(visit.illnesses) : null],
                      ['Symptoms', visit.symptoms],
                      ['Started', visit.illness_start_date && formatDay(visit.illness_start_date)],
                      ['Ended', visit.end_date && formatDay(visit.end_date)],
                    ]}
                  />
                </DetailSection>
              )}

              {(visit.injury_type || visit.injury_location || visit.treatment) && (
                <DetailSection title="Injury">
                  <Facts
                    facts={[
                      ['What', visit.injury_type],
                      ['Where', visit.injury_location],
                      ['Treatment', visit.treatment],
                    ]}
                  />
                </DetailSection>
              )}

              <Measurements visit={visit} person={person} />
              <Vision visit={visit} />

              {visit.visit_type === 'dental' && (
                <DetailSection title="Dental">
                  <Facts
                    facts={[
                      ['Procedure', capitalize(visit.dental_procedure_type)],
                      ['Cleaning', capitalize(visit.cleaning_type)],
                      ['Cavities found', visit.cavities_found],
                      ['Cavities filled', visit.cavities_filled],
                      ['X-rays', yesNo(visit.xrays_taken)],
                      ['Fluoride', yesNo(visit.fluoride_treatment)],
                      ['Sealants', yesNo(visit.sealants_applied)],
                      ['Next appointment', visit.next_appointment_date && formatDay(visit.next_appointment_date)],
                      ['Dental notes', visit.dental_notes],
                    ]}
                  />
                </DetailSection>
              )}

              {!!visit.vaccines_administered?.length && (
                <DetailSection title="Vaccines">
                  <div className={detail.tags}>
                    {visit.vaccines_administered.map((v) => (
                      <span key={v} className={ui.badge}>
                        {v}
                      </span>
                    ))}
                  </div>
                </DetailSection>
              )}

              {!!visit.prescriptions?.length && (
                <DetailSection title={visit.prescriptions.length > 1 ? 'Prescriptions' : 'Prescription'}>
                  <div className={styles.prescriptions}>
                    {visit.prescriptions.map((rx, i) => (
                      <div key={i} className={styles.prescription}>
                        <VisitTypeChip type="sick" />
                        <div>
                          <div className={ui.strong}>{rx.medication}</div>
                          {rx.dosage && <div>{rx.dosage}</div>}
                          <div className={`${ui.muted} ${ui.small}`}>
                            {[rx.duration, rx.notes].filter(Boolean).join('. ')}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </DetailSection>
              )}
            </>
          )}

          {visit.notes?.trim() && (
            <DetailSection title="Notes">
              <p className={detail.notes}>{visit.notes}</p>
            </DetailSection>
          )}
        </div>

        <div className={detail.column}>
          {(visit.location || visit.doctor_name || !!visit.tags?.length) && (
            <DetailSection title="Appointment">
              <Facts
                facts={[
                  ['Doctor', visit.doctor_name],
                  ['Location', visit.location],
                  ['Tags', visit.tags?.join(', ')],
                ]}
              />
            </DetailSection>
          )}

          {(canEdit || attachments.length > 0) && (
            <DetailSection title="Attachments">
              <div className={styles.files}>
                <FileList files={attachments} canEdit={canEdit} onChanged={reloadFiles} />
                {canEdit && (
                  <FileUpload
                    multiple
                    onUpload={async (file) => {
                      await visitsApi.uploadAttachment(visit.id, file);
                      await reloadFiles();
                    }}
                  />
                )}
              </div>
            </DetailSection>
          )}

          {history.length > 0 && (
            <DetailSection title="Change history">
              <ChangeHistory events={history} noun="Visit" />
            </DetailSection>
          )}
        </div>
      </div>

      {deleting && (
        <ConfirmDialog
          title="Delete this visit?"
          confirmLabel="Delete visit"
          busyLabel="Deleting…"
          danger
          busy={busy}
          onCancel={() => setDeleting(false)}
          onConfirm={() => void remove()}
        >
          {title} on {formatDay(visit.visit_date)} and its attachments are deleted. This can’t be undone.
        </ConfirmDialog>
      )}
      {notice}
    </div>
  );
}

const yesNo = (value: boolean | null) => (value == null ? null : value ? 'Yes' : 'No');

function capitalize(text: string | null): string | null {
  if (!text) return null;
  const words = text.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function Measurements({ visit, person }: { visit: Visit; person: Person }) {
  const growth = growthAt(person, visit.visit_date, visit);
  const measured = [
    visit.height_value != null && {
      label: 'Height',
      value: formatHeight(visit.height_value),
      percentile: growth.heightPercentile,
    },
    visit.weight_value != null && {
      label: 'Weight',
      value: formatWeight(visit.weight_value, visit.weight_ounces),
      percentile: growth.weightPercentile,
    },
    growth.bmi != null && {
      label: 'BMI',
      value: String(growth.bmi),
      percentile: growth.bmiPercentile,
    },
    visit.head_circumference_value != null && {
      label: 'Head size',
      value: formatShortLength(visit.head_circumference_value),
      percentile: growth.headPercentile,
    },
    visit.blood_pressure && { label: 'Blood pressure', value: visit.blood_pressure, percentile: null },
    visit.heart_rate != null && {
      label: 'Heart rate',
      value: `${visit.heart_rate} bpm`,
      percentile: null,
    },
  ].filter((m) => !!m);
  if (measured.length === 0) return null;

  return (
    <DetailSection title="Measurements">
      <div className={styles.measurements}>
        {measured.map((m) => (
          <PercentileBar key={m.label} {...m} />
        ))}
      </div>
    </DetailSection>
  );
}

const hasValues = (eye: EyeRefraction | undefined) =>
  !!eye && (eye.sphere != null || eye.cylinder != null || eye.axis != null);

function Vision({ visit }: { visit: Visit }) {
  const refraction = visit.vision_refraction;
  const eyes = (
    [
      ['Right', refraction?.od],
      ['Left', refraction?.os],
    ] as const
  ).filter(([, eye]) => hasValues(eye));
  const ordered = [visit.ordered_glasses && 'glasses', visit.ordered_contacts && 'contacts'].filter(Boolean);
  if (eyes.length === 0 && !visit.vision_prescription && ordered.length === 0 && !refraction?.notes?.trim()) {
    return null;
  }

  return (
    <DetailSection title="Vision">
      {eyes.length > 0 && (
        <table className={`${ui.table} ${styles.eyes}`}>
          <thead>
            <tr>
              <th>Eye</th>
              <th className={ui.number}>Sphere</th>
              <th className={ui.number}>Cylinder</th>
              <th className={ui.number}>Axis</th>
            </tr>
          </thead>
          <tbody>
            {eyes.map(([name, eye]) => (
              <tr key={name}>
                <td className={ui.strong}>{name}</td>
                <td className={ui.number}>{formatPower(eye?.sphere ?? null)}</td>
                <td className={ui.number}>{formatPower(eye?.cylinder ?? null)}</td>
                <td className={ui.number}>{eye?.axis != null ? `${eye.axis}°` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Facts
        facts={[
          ['Prescription', eyes.length === 0 && visit.vision_prescription],
          ['Ordered', ordered.length > 0 && capitalize(ordered.join(' and '))],
          ['Vision notes', refraction?.notes?.trim()],
        ]}
      />
    </DetailSection>
  );
}

export default VisitDetailPage;
