import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ApiClientError } from '@lib/api';
import { openFormPage } from '@/test/form-page';
import ContributorRow from '../ContributorRow';

const prefs = vi.hoisted(() => ({
  contributor: false,
  addContributorBadge: vi.fn(),
  removeContributorBadge: vi.fn(),
}));
vi.mock('@/contexts/PreferencesContext', () => ({ usePreferences: () => prefs }));

const notify = vi.fn();
const enter = (code: string) => {
  openFormPage('/', '/', <ContributorRow notify={notify} />);
  fireEvent.click(screen.getByRole('button', { name: 'Enter code' }));
  fireEvent.change(screen.getByLabelText('Code'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Add badge' }));
};

beforeEach(() => {
  vi.resetAllMocks();
  prefs.contributor = false;
});

it('sends the code and closes', async () => {
  prefs.addContributorBadge.mockResolvedValue(undefined);
  enter('TRAJ-1');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(prefs.addContributorBadge).toHaveBeenCalledWith('TRAJ-1');
});

it('keeps a wrong code on screen and says so', async () => {
  prefs.addContributorBadge.mockRejectedValue(new ApiClientError('no', 400));
  enter('nope');
  expect(await screen.findByRole('alert')).toHaveTextContent('That code is not right');
  expect(screen.getByLabelText('Code')).toHaveValue('nope');
});

it('asks for a code before sending anything', () => {
  enter('  ');
  expect(screen.getByRole('alert')).toHaveTextContent('Enter the code');
  expect(prefs.addContributorBadge).not.toHaveBeenCalled();
});

it('can take the badge off', async () => {
  prefs.contributor = true;
  prefs.removeContributorBadge.mockResolvedValue(undefined);
  openFormPage('/', '/', <ContributorRow notify={notify} />);
  fireEvent.click(screen.getByRole('button', { name: 'Remove badge' }));
  await waitFor(() => expect(notify).toHaveBeenCalledWith('Badge removed'));
});
