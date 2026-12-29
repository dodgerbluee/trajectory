import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import Cropper, { type Area } from 'react-easy-crop';
import { LuCamera } from 'react-icons/lu';
import Button from './Button';
import Dialog from './Dialog';
import {
  cropToFile,
  isHeic,
  prepareImageSource,
  releaseImageSource,
  type PreparedImageSource,
} from '@lib/image-crop';
import styles from './AvatarPicker.module.css';

const MAX_BYTES = 10 * 1024 * 1024;

interface AvatarPickerProps {
  /** The current picture. */
  children: ReactNode;
  label: string;
  /** Gets the cropped square. The window stays open, with the message, if it throws. */
  onCropped: (file: File) => Promise<void> | void;
  disabled?: boolean;
}

/** A photo that opens the file picker when pressed, then lets you crop. */
function AvatarPicker({ children, label, onCropped, disabled }: AvatarPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<PreparedImageSource | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => () => releaseImageSource(source), [source]);

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // So picking the same file again still counts as a change
    e.target.value = '';
    if (!file) return;

    setOpen(true);
    setSource(null);
    setArea(null);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setError(null);
    if (file.size > MAX_BYTES) return setError('That photo is over 10 MB. Try a smaller one.');
    // Some Android phones send HEIC photos without an image type
    if (!file.type.startsWith('image/') && !isHeic(file)) return setError('That file is not a photo.');

    setStatus(isHeic(file) ? 'Converting photo…' : 'Loading photo…');
    try {
      setSource(await prepareImageSource(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open that photo.');
    }
  };

  const save = async () => {
    if (!source || !area) return;
    setSaving(true);
    setError(null);
    try {
      await onCropped(await cropToFile(source, area));
      setOpen(false);
      setSource(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the photo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        {children}
        <span className={styles.camera} aria-hidden="true">
          <LuCamera />
        </span>
      </button>
      <input ref={inputRef} type="file" accept="image/*,.heic,.heif" hidden onChange={(e) => void pick(e)} />
      {open && (
        <Dialog
          title="Crop the photo"
          width="520px"
          onClose={() => setOpen(false)}
          busy={saving}
          actions={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={() => void save()} disabled={!source || !area || saving}>
                {saving ? 'Saving…' : 'Use photo'}
              </Button>
            </>
          }
        >
          {source ? (
            <>
              <div className={styles.stage}>
                <Cropper
                  image={source.url}
                  crop={crop}
                  zoom={zoom}
                  aspect={1}
                  cropShape="round"
                  showGrid={false}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={(_, pixels) => setArea(pixels)}
                />
              </div>
              <label className={styles.zoom}>
                Zoom
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                />
              </label>
            </>
          ) : (
            !error && (
              <div className={styles.stage} role="status">
                {status}
              </div>
            )
          )}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}

export default AvatarPicker;
