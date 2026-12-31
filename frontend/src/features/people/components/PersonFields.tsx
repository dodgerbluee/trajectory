import { useEffect, useMemo } from 'react';
import { SegmentedControl } from '@radix-ui/themes';
import { PhotoButton } from '@shared/components/AvatarPicker';
import FormField, { FormFieldGroup } from '@shared/components/FormField';
import { usePhotoCrop } from '@shared/hooks/usePhotoCrop';
import { todayKey } from '@lib/health';
import type { Gender } from '@shared/types/api';
import type { usePersonFormState } from '../hooks/usePersonFormState';
import PersonAvatar from './PersonAvatar';
import styles from './PersonFields.module.css';

interface PersonFieldsProps {
  form: ReturnType<typeof usePersonFormState>;
  /** The saved photo, until a new one is picked. */
  avatar?: string | null;
  photo: File | null;
  onPhoto: (file: File) => void;
}

/** Photo, name, gender and birthday: what every profile starts with. */
function PersonFields({ form, avatar, photo, onPhoto }: PersonFieldsProps) {
  const { formData, updateField, errors } = form;
  // Cropped in place: a window over this form would hide what was typed
  const cropping = usePhotoCrop(onPhoto);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  return (
    <div className={styles.root}>
      <PhotoButton label={photo || avatar ? 'Change photo' : 'Add a photo'} onClick={cropping.choose}>
        {preview ? (
          <img src={preview} alt="" className={styles.photo} />
        ) : (
          <PersonAvatar avatar={avatar} gender={formData.gender} alt="" className={styles.photo} />
        )}
      </PhotoButton>
      {cropping.input}
      <div className={styles.fields}>
        <div className={styles.name}>
          <FormField
            label="Name"
            type="text"
            value={formData.name}
            onChange={(e) => updateField('name', e.target.value)}
            error={errors.name}
            autoComplete="off"
          />
        </div>
        <FormField
          label="Born"
          type="date"
          value={formData.date_of_birth}
          onChange={(e) => updateField('date_of_birth', e.target.value)}
          error={errors.date_of_birth}
          max={todayKey()}
        />
        <FormFieldGroup label="Gender">
          <SegmentedControl.Root
            value={formData.gender}
            onValueChange={(g) => updateField('gender', g as Gender)}
            className={styles.gender}
            style={{ minWidth: 0, width: '100%', height: 40 }}
            aria-label="Gender"
          >
            <SegmentedControl.Item value="female">Female</SegmentedControl.Item>
            <SegmentedControl.Item value="male">Male</SegmentedControl.Item>
          </SegmentedControl.Root>
        </FormFieldGroup>
      </div>
      {cropping.picked && (
        <div className={styles.crop}>
          {cropping.editor}
          {cropping.error && (
            <p role="alert" className={styles.error}>
              {cropping.error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default PersonFields;
