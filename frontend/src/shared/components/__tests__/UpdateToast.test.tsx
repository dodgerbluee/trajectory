import { act, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useKeepPage } from '@shared/hooks/useKeepPage';
import UpdateToast from '../UpdateToast';

const sw = vi.hoisted(() => ({
  arrive: () => {},
  reload: vi.fn(async () => {}),
  look: vi.fn(async () => {}),
}));
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: ({ onRegisteredSW }: { onRegisteredSW: (url: string, r: unknown) => void }) => {
    const needRefresh = useState(false);
    sw.arrive = () => needRefresh[1](true);
    onRegisteredSW('/sw.js', { update: sw.look });
    return { needRefresh, updateServiceWorker: sw.reload };
  },
}));

/** Only what the app uses: shared holders, and a request that gives up when there are any. */
function fakeLocks() {
  let held = 0;
  return {
    request: async (_name: string, options: LockOptions, run: (lock: unknown) => unknown) => {
      if (options.ifAvailable) return run(held === 0 ? {} : null);
      held += 1;
      await run({});
      held -= 1;
    },
  };
}

function Form() {
  useKeepPage();
  return null;
}

const show = (form = false) =>
  render(
    <MemoryRouter>
      <UpdateToast />
      <Link to="/visits">Visits</Link>
      {form && <Form />}
    </MemoryRouter>
  );
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const arrive = () => act(async () => sw.arrive());
const setHidden = (hidden: boolean) => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
  return act(async () => void document.dispatchEvent(new Event('visibilitychange')));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { locks: fakeLocks() }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sw.reload.mockClear();
  sw.look.mockClear();
});

it('switches at once when the app was just opened', async () => {
  show();
  await arrive();
  expect(sw.reload).toHaveBeenCalledTimes(1);
});

it('leaves someone who is reading alone until they go to another page', async () => {
  show();
  await wait(60_000);
  await arrive();
  expect(sw.reload).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  fireEvent.click(screen.getByText('Visits'));
  await wait(0);
  expect(sw.reload).toHaveBeenCalledTimes(1);
});

it('waits while something is open, and still offers the button', async () => {
  show(true);
  await arrive();
  fireEvent.click(screen.getByText('Visits'));
  await wait(0);
  expect(sw.reload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(sw.reload).toHaveBeenCalledTimes(1);
});

it('switches after a long time away, but not after a trip to the camera', async () => {
  show();
  await wait(60_000);
  await arrive();
  await setHidden(true);
  await wait(60_000);
  await setHidden(false);
  expect(sw.look).not.toHaveBeenCalled();
  expect(sw.reload).not.toHaveBeenCalled();
  await setHidden(true);
  await wait(5 * 60_000);
  await setHidden(false);
  expect(sw.look).toHaveBeenCalledTimes(1);
  expect(sw.reload).toHaveBeenCalledTimes(1);
});

it('keeps this version after "Later"', async () => {
  show(true);
  await arrive();
  fireEvent.click(screen.getByRole('button', { name: 'Later' }));
  fireEvent.click(screen.getByText('Visits'));
  await wait(0);
  expect(sw.reload).not.toHaveBeenCalled();
});

it('never switches by itself in a browser that cannot tell what is open', async () => {
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { locks: undefined }));
  show();
  await arrive();
  expect(sw.reload).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
});
