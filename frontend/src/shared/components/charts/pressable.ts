import type { HTMLAttributes, KeyboardEvent } from 'react';

/** A picture, or a button by mouse and keyboard when pressing it opens a bigger one. */
export function pressable(onPress: (() => void) | undefined): HTMLAttributes<HTMLElement> {
  if (!onPress) return { role: 'img' };
  return {
    role: 'button',
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); // Space would scroll the page
      onPress();
    },
  };
}
