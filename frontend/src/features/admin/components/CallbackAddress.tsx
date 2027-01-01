import { useEffect, useRef, useState } from 'react';
import { LuCheck, LuCopy } from 'react-icons/lu';
import Button from '@shared/components/Button';
import ui from '@shared/styles/ui.module.css';
import styles from './ProviderDialog.module.css';

/** Says so when the address is not the one the browser is using, which a proxy can cause. */
export function CallbackWarning({ address }: { address: string }) {
  if (address.startsWith(`${window.location.origin}/`)) return null;
  return <div>It does not start with the address you are using now. Behind a proxy, set TRUST_PROXY.</div>;
}

/** Where the provider sends people back to, with a button to copy it. */
function CallbackAddress({ address }: { address: string }) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(address);
      setResult('copied');
      timer.current = setTimeout(() => setResult(null), 2000);
    } catch {
      // The clipboard only works over HTTPS
      setResult('failed');
    }
  };

  return (
    <div className={styles.callback}>
      <span className={styles.label}>Callback address</span>
      <code className={styles.address}>{address}</code>
      <Button type="button" fullWidth onClick={() => void copy()} aria-label="Copy callback address">
        {result === 'copied' ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
        {result === 'copied' ? 'Copied' : 'Copy'}
      </Button>
      <span role="status" className={result === 'failed' ? styles.bad : ui.srOnly}>
        {result === 'copied' && 'Callback address copied'}
        {result === 'failed' && 'Could not copy. Select the address and copy it yourself.'}
      </span>
      <div className={styles.note}>
        <CallbackWarning address={address} />
      </div>
    </div>
  );
}

export default CallbackAddress;
