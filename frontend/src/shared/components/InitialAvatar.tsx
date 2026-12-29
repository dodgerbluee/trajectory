import styles from './InitialAvatar.module.css';

const HUES = ['violet', 'blue', 'jade', 'amber', 'crimson', 'plum'] as const;

/** An account's first letter on a color that stays the same for that name. */
function InitialAvatar({ name, size = 36 }: { name: string; size?: number }) {
  const sum = [...name].reduce((n, c) => n + c.charCodeAt(0), 0);
  return (
    <span
      className={styles.root}
      style={{ width: size, height: size }}
      data-hue={HUES[sum % HUES.length]}
      aria-hidden="true"
    >
      {(name.trim()[0] ?? '?').toUpperCase()}
    </span>
  );
}

export default InitialAvatar;
