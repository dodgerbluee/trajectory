import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import Cropper, { type Area } from 'react-easy-crop';
import { cropToFile, isHeic, prepareImageSource, releaseImageSource, type PreparedImageSource } from '@lib/image-crop';
import styles from '../components/AvatarPicker.module.css';

const MAX_BYTES = 10 * 1024 * 1024;

/** Choosing a photo and cropping it to a square. `onCrop` runs each time the crop settles. */
export function usePhotoCrop(onCrop?: (file: File) => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState(false);
  const [source, setSource] = useState<PreparedImageSource | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const latest = useRef(0);

  useEffect(() => () => releaseImageSource(source), [source]);

  const reset = () => {
    setPicked(false);
    setSource(null);
    setArea(null);
    setError(null);
  };

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // So picking the same file again still counts as a change
    e.target.value = '';
    if (!file) return;

    reset();
    setPicked(true);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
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

  const settle = (pixels: Area) => {
    setArea(pixels);
    if (!onCrop || !source) return;
    const turn = ++latest.current;
    cropToFile(source, pixels).then(
      (file) => turn === latest.current && onCrop(file),
      () => setError('Could not use that photo. Try another one.')
    );
  };

  return {
    /** A photo was chosen, so there is something to show, even if it is only why it can't be used. */
    picked,
    ready: source !== null && area !== null,
    error,
    choose: () => inputRef.current?.click(),
    reset,
    getFile: () => cropToFile(source!, area!),
    input: <input ref={inputRef} type="file" accept="image/*,.heic,.heif" hidden onChange={(e) => void pick(e)} />,
    editor: source ? (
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
            onCropComplete={(_, pixels) => settle(pixels)}
          />
        </div>
        <label className={styles.zoom}>
          Zoom
          <input type="range" min={1} max={3} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        </label>
      </>
    ) : (
      !error && (
        <div className={styles.stage} role="status">
          {status}
        </div>
      )
    ),
  };
}
