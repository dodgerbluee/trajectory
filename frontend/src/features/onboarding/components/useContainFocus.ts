import { useEffect, type RefObject } from 'react';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)';

function focusableIn(element: Element): HTMLElement[] {
  return [element, ...element.querySelectorAll('*')].filter((e): e is HTMLElement => e.matches(FOCUSABLE));
}

/** Menus and dialogs opened from the page keep hold of the focus on their own. */
const hasOwnFocusTrap = (element: Element | null, card: Element) =>
  !card.contains(element) && !!element?.closest('[role="menu"], [role="dialog"]');

/**
 * Moves focus to the card when it appears and gives it back when it goes. While
 * `contained`, Tab only goes round the card and `target`, the part of the page in the spotlight.
 */
export function useContainFocus(card: RefObject<HTMLElement | null>, contained: boolean, target?: Element): void {
  useEffect(() => {
    const before = document.activeElement;
    if (card.current && !hasOwnFocusTrap(before, card.current)) card.current.focus();
    return () => {
      // Only if nothing else has taken the focus since
      if (document.activeElement !== document.body) return;
      const back = before?.isConnected && before !== document.body ? before : document.getElementById('main');
      if (back instanceof HTMLElement) back.focus();
    };
  }, [card]);

  useEffect(() => {
    if (!contained) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !card.current || hasOwnFocusTrap(document.activeElement, card.current)) return;
      e.preventDefault();
      const stops = [...focusableIn(card.current), ...(target ? focusableIn(target) : [])];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (at <= 0 ? stops.length : at) - 1 : (at + 1) % stops.length;
      stops[next]?.focus();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [card, contained, target]);
}
