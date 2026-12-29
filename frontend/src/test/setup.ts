import '@testing-library/jest-dom/vitest';

// jsdom has no ResizeObserver; Radix menus need one to position themselves.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
