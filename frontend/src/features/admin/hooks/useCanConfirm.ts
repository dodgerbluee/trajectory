import { useAuth } from '@/contexts/AuthContext';

/** Whether you have a password to confirm with. Without one, the server refuses what asks for it. */
export const useCanConfirm = (): boolean => useAuth().user?.hasPassword !== false;
