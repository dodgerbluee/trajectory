import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { LuCircleAlert, LuCircleCheck, LuInfo, LuX } from 'react-icons/lu';
import styles from './Notification.module.css';

interface NotificationProps {
  message: string;
  type: 'success' | 'error' | 'info';
  onClose: () => void;
  duration?: number;
}

const ICONS = { success: LuCircleCheck, error: LuCircleAlert, info: LuInfo };

function Notification({ message, type, onClose, duration = 5000 }: NotificationProps) {
  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [duration, onClose]);

  const Icon = ICONS[type];

  // In the body so it shows above any open dialog
  return createPortal(
    <div className={styles.root} role={type === 'error' ? 'alert' : 'status'}>
      <Icon className={`${styles.icon} ${styles[type]}`} aria-hidden="true" />
      <span className={styles.message}>{message}</span>
      <button type="button" onClick={onClose} className={styles.close} aria-label="Close">
        <LuX aria-hidden="true" />
      </button>
    </div>,
    document.body
  );
}

export default Notification;
