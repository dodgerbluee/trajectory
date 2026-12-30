import { peopleApi } from './api';
import { loadedObjectUrl, loadObjectUrl } from './object-urls';

/** The photo's object URL. Everyone showing the same photo shares one download. */
export const loadAvatar = (avatar: string) => loadObjectUrl(`avatar-${avatar}`, () => peopleApi.downloadAvatar(avatar));

/** The same, when it is already here. */
export const loadedAvatar = (avatar: string) => loadedObjectUrl(`avatar-${avatar}`);
