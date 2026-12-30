import { useEffect, useRef, useState } from 'react';
import { DropdownMenu, IconButton } from '@radix-ui/themes';
import { LuEllipsis, LuFileText } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import Button from './Button';
import ConfirmDialog from './ConfirmDialog';
import Dialog from './Dialog';
import FormField from './FormField';
import { useNotify } from '../hooks/useNotify';
import { attachmentsApi, errorMessage } from '@lib/api';
import { downloadAttachment, openAttachment } from '@lib/attachments';
import { formatDay, toDayKey } from '@lib/health';
import ui from '../styles/ui.module.css';
import styles from './FileList.module.css';

export interface StoredFile {
  id: number;
  original_filename: string;
  file_type: string;
  file_size: number;
  /** After the size, e.g. the visit it belongs to. */
  detail?: string;
  created_at?: string;
}

interface FileListProps {
  files: StoredFile[];
  onChanged: () => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Saved files: press one to open it; the menu downloads, renames and deletes. */
function FileList({ files, onChanged }: FileListProps) {
  const { canEdit } = useFamilyPermissions();
  const [notify, notice] = useNotify();
  const [open, setOpen] = useState<{ kind: 'rename' | 'delete'; file: StoredFile } | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => setOpen(null);

  const run = async (action: () => Promise<unknown>, done: string, failed: string) => {
    setBusy(true);
    try {
      await action();
      notify(done);
      close();
      onChanged();
    } catch (err) {
      notify(errorMessage(err, failed), 'error');
    } finally {
      setBusy(false);
    }
  };

  const show = async (open: typeof openAttachment, file: StoredFile) => {
    try {
      await open(file);
    } catch (err) {
      notify(errorMessage(err, 'Could not open the file'), 'error');
    }
  };

  return (
    <>
      <ul className={styles.list}>
        {files.map((file) => (
          <li key={file.id} className={styles.file}>
            <button type="button" className={styles.open} onClick={() => void show(openAttachment, file)}>
              <Preview file={file} />
              <span className={ui.rowText}>
                <span className={ui.rowTitle}>{file.original_filename}</span>
                <span className={ui.rowSub}>
                  {[
                    `${file.file_type === 'application/pdf' ? 'PDF' : 'Image'}, ${formatSize(file.file_size)}`,
                    file.detail,
                    file.created_at && `Added ${formatDay(toDayKey(new Date(file.created_at)))}`,
                  ]
                    .filter(Boolean)
                    .join('. ')}
                </span>
              </span>
            </button>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                <IconButton
                  variant="ghost"
                  color="gray"
                  highContrast
                  size="3"
                  aria-label={`More for ${file.original_filename}`}
                >
                  <LuEllipsis aria-hidden="true" />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content variant="soft" align="end">
                <DropdownMenu.Item onSelect={() => void show(downloadAttachment, file)}>
                  Download
                </DropdownMenu.Item>
                {canEdit && (
                  <>
                    <DropdownMenu.Item
                      onSelect={() => {
                        setName(file.original_filename);
                        setOpen({ kind: 'rename', file });
                      }}
                    >
                      Rename
                    </DropdownMenu.Item>
                    <DropdownMenu.Item color="red" onSelect={() => setOpen({ kind: 'delete', file })}>
                      Delete
                    </DropdownMenu.Item>
                  </>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </li>
        ))}
      </ul>
      {open?.kind === 'rename' && (
        <Dialog
          title="Rename file"
          onClose={close}
          busy={busy}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={close} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" form="rename-file" disabled={busy || !name.trim()}>
                {busy ? 'Saving…' : 'Rename'}
              </Button>
            </>
          }
        >
          <form
            id="rename-file"
            onSubmit={(e) => {
              e.preventDefault();
              // React bubbles this through the dialog to any form around the list
              e.stopPropagation();
              if (!name.trim()) return;
              void run(
                () => attachmentsApi.rename(open.file.id, name.trim()),
                'File renamed',
                'Could not rename it'
              );
            }}
          >
            <FormField label="Name" type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </form>
        </Dialog>
      )}
      {open?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete ${open.file.original_filename}?`}
          confirmLabel="Delete"
          busyLabel="Deleting…"
          danger
          busy={busy}
          onCancel={close}
          onConfirm={() =>
            void run(() => attachmentsApi.delete(open.file.id), 'File deleted', 'Could not delete it')
          }
        >
          This can’t be undone.
        </ConfirmDialog>
      )}
      {notice}
    </>
  );
}

/** A small picture for images, loaded once scrolled into view. An icon for the rest. */
function Preview({ file }: { file: StoredFile }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string>();
  const isImage = file.file_type.startsWith('image/');

  useEffect(() => {
    if (!isImage || !ref.current) return;
    let created: string | undefined;
    let gone = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      attachmentsApi.download(file.id).then(
        (blob) => {
          if (gone) return;
          created = URL.createObjectURL(blob);
          setUrl(created);
        },
        () => undefined // The icon stays
      );
    });
    observer.observe(ref.current);
    return () => {
      gone = true;
      observer.disconnect();
      if (created) URL.revokeObjectURL(created);
    };
  }, [file.id, isImage]);

  return (
    <span ref={ref} className={styles.preview} aria-hidden="true">
      {url ? <img src={url} alt="" /> : <LuFileText />}
    </span>
  );
}

export default FileList;
