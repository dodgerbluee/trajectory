import { useEffect, useState } from 'react';

/**
 * Whether a media query matches. CSS is better for most things. This is for
 * showing different components, such as the tab bar on phones.
 */
function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);

  return matches;
}

/** The width where the stylesheets switch to the phone layout too. */
export const useIsMobile = () => useMediaQuery('(max-width: 767px)');

export const usePrefersReducedMotion = () => useMediaQuery('(prefers-reduced-motion: reduce)');
