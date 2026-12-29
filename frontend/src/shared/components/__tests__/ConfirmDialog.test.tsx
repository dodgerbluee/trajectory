import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Theme } from '@radix-ui/themes';
import ConfirmDialog from '../ConfirmDialog';

describe('ConfirmDialog', () => {
  it('waits for the phrase before confirming', async () => {
    const [onConfirm, onCancel] = [vi.fn(), vi.fn()];
    render(
      <Theme>
        <ConfirmDialog title="Delete?" confirmLabel="Delete" phrase="Ella" danger onConfirm={onConfirm} onCancel={onCancel}>
          Gone for good.
        </ConfirmDialog>
      </Theme>
    );
    const user = userEvent.setup();
    const button = screen.getByRole('button', { name: 'Delete' });
    expect(button).toBeDisabled();
    await user.type(screen.getByRole('textbox'), 'Ella');
    await user.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });
});
