import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { expect, it } from 'vitest';
import { useEditorLocation } from '../useEditorLocation';

function Probe() {
  const { page, editor } = useEditorLocation();
  return <p>{`${page.pathname}${page.search} | ${editor?.pathname ?? 'none'}`}</p>;
}

function start(url: string) {
  const router = createMemoryRouter([{ path: '*', element: <Probe /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}

it('keeps the page a form was opened from', async () => {
  const router = start('/people/3?tab=visits');
  expect(screen.getByText('/people/3?tab=visits | none')).toBeInTheDocument();
  await act(() => router.navigate('/visits/new'));
  expect(screen.getByText('/people/3?tab=visits | /visits/new')).toBeInTheDocument();
});

it('shows the record behind its form when the form is opened directly', () => {
  start('/visits/7/edit');
  expect(screen.getByText('/visits/7 | /visits/7/edit')).toBeInTheDocument();
});

it('never puts the sign-in page behind a form', async () => {
  const router = start('/login');
  await act(() => router.navigate('/illnesses/new'));
  expect(screen.getByText('/illnesses | /illnesses/new')).toBeInTheDocument();
});
