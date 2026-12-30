import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TagInput from '../TagInput';

describe('TagInput', () => {
  it('renders tags and input', () => {
    render(
      <TagInput id="tags" tags={['react', 'typescript']} onChange={() => undefined} />
    );

    expect(screen.getByText('react')).toBeInTheDocument();
    expect(screen.getByText('typescript')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('adds a new tag on Enter key', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(<TagInput id="tags" tags={['react']} onChange={handleChange} />);

    await user.type(screen.getByRole('textbox'), 'vite{Enter}');
    expect(handleChange).toHaveBeenCalledWith(['react', 'vite']);
  });

  it('does not add duplicate tags', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(<TagInput id="tags" tags={['react']} onChange={handleChange} />);

    await user.type(screen.getByRole('textbox'), 'react{Enter}');
    expect(handleChange).not.toHaveBeenCalled();
  });

  it('removes tag on button click', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(<TagInput id="tags" tags={['react', 'vue']} onChange={handleChange} />);

    await user.click(screen.getByLabelText('Remove react'));
    expect(handleChange).toHaveBeenCalledWith(['vue']);
  });

  it('removes last tag on Backspace when input empty', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(<TagInput id="tags" tags={['react', 'vue']} onChange={handleChange} />);

    const input = screen.getByRole('textbox');
    await user.click(input);
    await user.keyboard('{Backspace}');
    expect(handleChange).toHaveBeenCalledWith(['react']);
  });

  it('keeps a tag that was typed but not entered', async () => {
    const onChange = vi.fn();
    render(<TagInput id="tags" tags={['a']} onChange={onChange} />);
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox'), 'follow-up');
    await user.tab();
    expect(onChange).toHaveBeenCalledWith(['a', 'follow-up']);
  });
});
