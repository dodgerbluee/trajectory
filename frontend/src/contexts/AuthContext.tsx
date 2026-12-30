import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { authApi, type RegisterInput } from '@lib/api';
import { endSession, getAccessToken, getRefreshToken, getUser, onSessionChange, startSession, updateUser } from '@lib/session';
import type { User } from '@shared/types/api';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  /** Signed in, but who it is has yet to arrive. */
  isLoading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Gives the name of the family they joined, if they had a usable invite. */
  register: (input: RegisterInput) => Promise<string | null>;
  /** Fetches the user's details again. Keeps the ones we have if the server can't be reached. */
  checkAuth: () => Promise<void>;
  updateUsername: (newUsername: string, currentPassword: string) => Promise<void>;
  updatePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  setSession: (user: User, accessToken: string, refreshToken: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function login(username: string, password: string) {
  const { data } = await authApi.login(username, password);
  await startSession(data.user, data.accessToken, data.refreshToken);
}

async function register(input: RegisterInput) {
  const { data } = await authApi.register(input);
  await startSession(data.user, data.accessToken, data.refreshToken);
  return data.family?.family_name ?? null;
}

async function logout() {
  const refreshToken = getRefreshToken();
  await endSession();
  // Without a connection the server's side of the session simply expires
  if (refreshToken) await authApi.logout(refreshToken).catch(() => undefined);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const user = useSyncExternalStore(onSessionChange, getUser);
  const [checked, setChecked] = useState(false);

  const checkAuth = useCallback(async () => {
    const before = getUser()?.id;
    try {
      if (!getAccessToken()) return;
      const { data } = await authApi.getMe();
      // Someone else may have signed in from another tab meanwhile
      if (before === undefined || getUser()?.id === before) updateUser(data);
    } catch {
      // A rejected session has already ended. Anything else is no reason to sign out.
    } finally {
      setChecked(true);
    }
  }, []);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      isAuthenticated: user !== null,
      isLoading: user === null && !checked && getAccessToken() !== null,
      login,
      logout,
      register,
      checkAuth,
      updateUsername: async (newUsername, currentPassword) => {
        await authApi.updateUsername(newUsername, currentPassword);
        await checkAuth();
      },
      updatePassword: async (currentPassword, newPassword) => {
        await authApi.updatePassword(currentPassword, newPassword);
      },
      setSession: startSession,
    }),
    [user, checked, checkAuth]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
