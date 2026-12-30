import { useEffect, useState } from 'react';
import { loadAvatar, loadedAvatar } from '@lib/avatars';
import { API_BASE_URL } from '@lib/env';
import type { Gender } from '@shared/types/api';

/** Keeps the space while a photo loads. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

interface PersonAvatarProps {
  /** Null for the drawn one. */
  avatar: string | null | undefined;
  gender: Gender;
  alt?: string;
  className?: string;
}

function PersonAvatar({ avatar, gender, alt = 'Avatar', className }: PersonAvatarProps) {
  const [loaded, setLoaded] = useState<{ avatar: string; url: string | null }>();

  useEffect(() => {
    if (!avatar) return;
    let current = true;
    loadAvatar(avatar)
      .catch(() => null)
      .then((url) => current && setLoaded({ avatar, url }));
    return () => {
      current = false;
    };
  }, [avatar]);

  const drawn = `${API_BASE_URL}/api/avatars/default-${gender === 'male' ? 'boy' : 'girl'}.svg`;
  const photo = avatar && (loaded?.avatar === avatar ? loaded.url : (loadedAvatar(avatar) ?? BLANK));

  return <img src={photo || drawn} alt={alt} className={className} />;
}

export default PersonAvatar;
