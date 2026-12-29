import ui from '@shared/styles/ui.module.css';

/** Gray shapes where a page's cards will be. */
function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className={ui.page} role="status" aria-label="Loading">
      <div className={ui.skeletonTitle} />
      <div className={ui.skeletonGrid}>
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className={ui.skeletonCard} />
        ))}
      </div>
    </div>
  );
}

export default PageSkeleton;
