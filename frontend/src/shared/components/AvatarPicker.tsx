import type { ReactNode } from 'react';
import { LuCamera } from 'react-icons/lu';
import { usePhotoCrop } from '../hooks/usePhotoCrop';
import FormDialog from './FormDialog';
import styles from './AvatarPicker.module.css';

interface PhotoButtonProps {
  /** The current picture. */
  children: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

/** A round photo with a camera on it, to press. */
export function PhotoButton({ children, label, onClick, disabled }: PhotoButtonProps) {
  return (
    <button type="button" className={styles.trigger} aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      {children}
      <span className={styles.camera} aria-hidden="true">
        <LuCamera />
      </span>
    </button>
  );
}

interface AvatarPickerProps {
  children: ReactNode;
  label: string;
  /** Gets the cropped square. The window stays open, with the message, if it throws. */
  onCropped: (file: File) => Promise<void>;
}

/** A photo that opens the file picker when pressed, then a window to crop in. Inside a form, use `usePhotoCrop`. */
function AvatarPicker({ children, label, onCropped }: AvatarPickerProps) {
  const photo = usePhotoCrop();

  return (
    <>
      <PhotoButton label={label} onClick={photo.choose}>
        {children}
      </PhotoButton>
      {photo.input}
      {photo.picked && (
        <FormDialog
          title="Crop the photo"
          submitLabel="Use photo"
          canSubmit={photo.ready}
          dirty={photo.ready}
          failed="Could not save the photo."
          onSubmit={async () => {
            await onCropped(await photo.getFile());
            photo.reset();
          }}
          onClose={photo.reset}
        >
          {photo.editor}
          {photo.error && (
            <p role="alert" className={styles.error}>
              {photo.error}
            </p>
          )}
        </FormDialog>
      )}
    </>
  );
}

export default AvatarPicker;
