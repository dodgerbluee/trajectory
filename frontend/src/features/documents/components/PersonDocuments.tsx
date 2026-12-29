import { useCallback, useEffect, useState } from 'react';
import { SegmentedControl } from '@radix-ui/themes';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import ErrorMessage from '@shared/components/ErrorMessage';
import FileList, { type StoredFile } from '@shared/components/FileList';
import FileUpload from '@shared/components/FileUpload';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import { peopleApi, visitsApi } from '@lib/api-client';
import { formatDay, toDayKey, visitTitle } from '@lib/health';
import type { Person, Visit } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';

interface PersonDocumentsProps {
  person: Person;
  /** This person's visits. */
  visits: Visit[];
  /** Show vaccine records only, with a place to add one. */
  vaccineRecordsOnly?: boolean;
}

type Row = StoredFile & { source: 'visit' | 'vaccine'; created_at: string };

/** Every file for a person: from visits, plus vaccine records added on their own. */
function PersonDocuments({ person, visits, vaccineRecordsOnly = false }: PersonDocumentsProps) {
  const { canEdit } = useFamilyPermissions();
  const [files, setFiles] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [show, setShow] = useState<'all' | Row['source']>('all');

  const withFiles = vaccineRecordsOnly
    ? ''
    : visits
        .filter((v) => v.has_attachments)
        .map((v) => v.id)
        .join(',');

  const load = useCallback(async () => {
    try {
      const [own, ...perVisit] = await Promise.all([
        peopleApi.getAttachments(person.id),
        ...withFiles
          .split(',')
          .filter(Boolean)
          .map((id) => visitsApi.getAttachments(Number(id))),
      ]);
      const rows: Row[] = [
        ...own.data.map((f) => ({
          ...f,
          source: 'vaccine' as const,
          detail: `Vaccine record, added ${formatDay(toDayKey(new Date(f.created_at)))}`,
        })),
        ...perVisit.flatMap((res) =>
          res.data.map((f) => {
            const visit = visits.find((v) => v.id === f.visit_id);
            return {
              ...f,
              source: 'visit' as const,
              detail: visit && `${visitTitle(visit)}, ${formatDay(visit.visit_date)}`,
            };
          })
        ),
      ];
      setFiles(rows.sort((a, b) => b.created_at.localeCompare(a.created_at)));
      setFailed(false);
    } catch {
      setFailed(true);
    }
    // `visits` only names the files; withFiles says when they need fetching again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person.id, withFiles]);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed) return <ErrorMessage message="Could not load the files" onRetry={() => void load()} />;
  if (!files) return <LoadingSpinner message="Loading files…" />;

  const shown = files.filter((f) => show === 'all' || f.source === show);
  const mixed = new Set(files.map((f) => f.source)).size > 1;

  return (
    <div className={ui.page}>
      {mixed && (
        <SegmentedControl.Root
          value={show}
          onValueChange={(v) => setShow(v as typeof show)}
          aria-label="Show"
          style={{ alignSelf: 'flex-start' }}
        >
          <SegmentedControl.Item value="all">All</SegmentedControl.Item>
          <SegmentedControl.Item value="visit">From visits</SegmentedControl.Item>
          <SegmentedControl.Item value="vaccine">Vaccine records</SegmentedControl.Item>
        </SegmentedControl.Root>
      )}
      {files.length === 0 && !vaccineRecordsOnly && (
        <p className={ui.empty}>
          No files yet. Attach them to a visit, or add a vaccine record under Vaccines.
        </p>
      )}
      <FileList files={shown} onChanged={() => void load()} />
      {vaccineRecordsOnly && canEdit && (
        <FileUpload
          onUpload={async (file) => {
            await peopleApi.uploadAttachment(person.id, file, 'vaccine_report');
            await load();
          }}
        />
      )}
    </div>
  );
}

export default PersonDocuments;
