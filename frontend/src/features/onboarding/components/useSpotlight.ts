import { useEffect, useState } from 'react';

export interface Spotlight {
  element: Element;
  rect: DOMRect;
}

/** The same thing can be on the page twice, once for phones and once for desktops. */
function findVisible(selectors: string[]): Element | undefined {
  for (const selector of selectors) {
    const found = [...document.querySelectorAll(selector)].find((e) => e.getClientRects().length > 0);
    if (found) return found;
  }
}

const sameRect = (a: DOMRect, b: DOMRect) =>
  a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;

/** Follows the first of `selectors` that is on the page as the page changes around it. Pass a stable array. */
export function useSpotlight(selectors: string[] | undefined): Spotlight | null {
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);

  useEffect(() => {
    if (!selectors) return;
    let frame = 0;

    const measure = () => {
      frame = 0;
      const element = findVisible(selectors);
      const rect = element?.getBoundingClientRect();
      setSpotlight((last) => {
        if (!element || !rect) return null;
        return last?.element === element && sameRect(last.rect, rect) ? last : { element, rect };
      });
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(measure);
    };

    measure();
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, { childList: true, subtree: true, attributes: true });
    const sizes = new ResizeObserver(schedule);
    sizes.observe(document.body);
    const moves = ['scroll', 'resize', 'animationend', 'transitionend'];
    for (const type of moves) window.addEventListener(type, schedule, true);

    return () => {
      cancelAnimationFrame(frame);
      mutations.disconnect();
      sizes.disconnect();
      for (const type of moves) window.removeEventListener(type, schedule, true);
      setSpotlight(null);
    };
  }, [selectors]);

  return spotlight;
}
