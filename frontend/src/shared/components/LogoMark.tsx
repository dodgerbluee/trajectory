interface LogoMarkProps {
  size?: number;
  /** For contributors. */
  gold?: boolean;
}

/** The trend-line mark, drawn in the current accent color or in gold. */
function LogoMark({ size = 26, gold = false }: LogoMarkProps) {
  return (
    <svg width={size} height={size * 0.83} viewBox="4 6 24 20" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path
        d="M7 22l5-6.5 4.5 5.5L23 11M17.5 11.2L24 9.5l.2 6.8"
        fill="none"
        stroke={gold ? 'var(--color-gold)' : 'var(--color-link)'}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default LogoMark;
