import { useEffect, useState } from 'react';
import { loadAvatar, loadedAvatar } from '@lib/avatars';
import InitialAvatar from './InitialAvatar';

interface UserAvatarProps {
  /** For the initial, when there is no photo. */
  name: string;
  avatar: string | null | undefined;
  size?: number;
}

/** An account's photo, or its initial. */
function UserAvatar({ name, avatar, size = 36 }: UserAvatarProps) {
  const [loaded, setLoaded] = useState<{ avatar: string; url: string }>();

  useEffect(() => {
    if (!avatar) return;
    let current = true;
    loadAvatar(avatar).then(
      (url) => current && setLoaded({ avatar, url }),
      () => undefined // The initial stays
    );
    return () => {
      current = false;
    };
  }, [avatar]);

  const url = avatar && (loaded?.avatar === avatar ? loaded.url : loadedAvatar(avatar));
  if (!url) return <InitialAvatar name={name} size={size} />;
  return (
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      style={{ flex: 'none', borderRadius: '50%', objectFit: 'cover' }}
    />
  );
}

export default UserAvatar;
