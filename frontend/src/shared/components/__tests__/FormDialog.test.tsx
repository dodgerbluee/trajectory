import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Theme } from '@radix-ui/themes';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { FormProblem } from '@lib/problems';
import FormDialog from '../FormDialog';

function open(onSubmit: () => Promise<unknown>) {
  function Page() {
    const [shown, setShown] = useState(false);
    const [name, setName] = useState('');
    return (
      <Theme>
        <button onClick={() => setShown(true)}>Rename</button>
        {shown && (
          <FormDialog
            title="Rename it"
            submitLabel="Save"
            failed="Could not save"
            dirty={name !== ''}
            onSubmit={() => onSubmit().then(() => setShown(false))}
            onClose={() => setShown(false)}
          >
            <input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          </FormDialog>
        )}
      </Theme>
    );
  }
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <Page /> }])} />);
}

it('starts in the first field and gives the focus back', async () => {
  const user = userEvent.setup();
  open(() => Promise.resolve());
  await user.click(screen.getByRole('button', { name: 'Rename' }));
  await waitFor(() => expect(screen.getByLabelText('Name')).toHaveFocus());
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Rename' })).toHaveFocus());
});

it('cannot be closed or sent twice while saving, and closes when saved', async () => {
  const user = userEvent.setup();
  let done = () => {};
  const onSubmit = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
  open(onSubmit);
  await user.click(screen.getByRole('button', { name: 'Rename' }));
  await user.type(screen.getByLabelText('Name'), 'x{Enter}{Enter}');
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  expect(screen.getByLabelText('Name')).toBeDisabled();
  await user.keyboard('{Escape}');
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(onSubmit).toHaveBeenCalledTimes(1);
  done();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('stays open with the reason and what was typed when saving fails', async () => {
  const user = userEvent.setup();
  open(() => Promise.reject(new FormProblem('Pick someone.')));
  await user.click(screen.getByRole('button', { name: 'Rename' }));
  await user.type(screen.getByLabelText('Name'), 'Ada{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent('Pick someone.');
  expect(screen.getByLabelText('Name')).toHaveValue('Ada');
  await waitFor(() => expect(screen.getByLabelText('Name')).toHaveFocus());
});
