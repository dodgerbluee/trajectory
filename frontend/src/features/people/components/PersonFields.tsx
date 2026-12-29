import { useEffect, useMemo } from 'react';
import { SegmentedControl } from '@radix-ui/themes';
import AvatarPicker from '@shared/components/AvatarPicker';
import FormField, { FormFieldGroup } from '@shared/components/FormField';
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
  disabled: boolean;
}

/** Photo, name, gender and birthday: what every profile starts with. */
function PersonFields({ form, avatar, photo, onPhoto, disabled }: PersonFieldsProps) {
  const { formData, updateField, errors } = form;
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  return (
    <div className={styles.root}>
      <AvatarPicker label={photo || avatar ? 'Change photo' : 'Add a photo'} onCropped={onPhoto} disabled={disabled}>
        {preview ? (
          <img src={preview} alt="" className={styles.photo} />
        ) : (
          <PersonAvatar avatar={avatar} gender={formData.gender} alt="" className={styles.photo} />
        )}
      </AvatarPicker>
      <div className={styles.fields}>
        <div className={styles.name}>
          <FormField
            label="Name"
            type="text"
            value={formData.name}
            onChange={(e) => updateField('name', e.target.value)}
            error={errors.name}
            autoComplete="off"
            disabled={disabled}
          />
        </div>
        <FormField
          label="Born"
          type="date"
          value={formData.date_of_birth}
          onChange={(e) => updateField('date_of_birth', e.target.value)}
          error={errors.date_of_birth}
          max={todayKey()}
          disabled={disabled}
        />
        <FormFieldGroup label="Gender">
          <SegmentedControl.Root
            value={formData.gender}
            onValueChange={(g) => !disabled && updateField('gender', g as Gender)}
            style={{ minWidth: 0, width: '100%', height: 40 }}
            aria-label="Gender"
          >
            <SegmentedControl.Item value="female">Female</SegmentedControl.Item>
            <SegmentedControl.Item value="male">Male</SegmentedControl.Item>
          </SegmentedControl.Root>
        </FormFieldGroup>
      </div>
    </div>
  );
}

export default PersonFields;
