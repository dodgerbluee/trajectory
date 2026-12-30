import { useEffect, useState } from 'react';
import { authApi } from '@lib/api';
import type { SsoProvider } from '@shared/types/api';

/** Ways to sign in besides a password. Offers the password form if the server doesn't say. */
export function useSSOProviders() {
  const [options, setOptions] = useState<{ providers: SsoProvider[]; allowLocalLogin: boolean }>({
    providers: [],
    allowLocalLogin: true,
  });

  useEffect(() => {
    let active = true;
    authApi.getSsoProviders().then(
      ({ data }) => active && setOptions(data),
      () => undefined
    );
    return () => {
      active = false;
    };
  }, []);

  return options;
}
