import { useRef, useState, type DragEvent } from 'react';
import { useKeepPage } from '@shared/hooks/useKeepPage';
import { ATTACHMENT_ACCEPT, attachmentProblem } from '@lib/attachments';
import styles from './FileUpload.module.css';

interface FileUploadProps {
  onUpload: (file: File) => Promise<void>;
  disabled?: boolean;
  multiple?: boolean;
}

/** Drop files on it or press it to choose. */
function FileUpload({ onUpload, disabled = false, multiple = false }: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  useKeepPage(uploading);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const off = disabled || uploading;

  const upload = async (list: FileList | null) => {
    const files = Array.from(list ?? []).slice(0, multiple ? undefined : 1);
    if (files.length === 0 || off) return;
    const problems = files.map(attachmentProblem).filter(Boolean);
    if (problems.length > 0) return setError(problems.join(' '));

    setError(null);
    setUploading(true);
    try {
      for (const file of files) await onUpload(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void upload(e.dataTransfer.files);
  };

  return (
    <div>
      <button
        type="button"
        className={styles.zone}
        data-over={over || undefined}
        disabled={off}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {uploading ? 'Uploading…' : 'Drop a file or choose one'}
        <span className={styles.hint}>JPEG, PNG, GIF, WebP or PDF, up to 10 MB</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ATTACHMENT_ACCEPT}
        multiple={multiple}
        hidden
        onChange={(e) => {
          // Reset after reading so the same file can be chosen again
          void upload(e.target.files).finally(() => {
            if (inputRef.current) inputRef.current.value = '';
          });
        }}
      />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default FileUpload;
