import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom';

/** Opens `page` at `url`, beside a link away from it. */
export function openFormPage(path: string, url: string, page: ReactNode) {
  const element = (
    <>
      {page}
      <Link to="/elsewhere">Elsewhere</Link>
    </>
  );
  const router = createMemoryRouter(
    [
      { path, element },
      { path: '*', element: <p>Another page</p> },
    ],
    { initialEntries: [url] }
  );
  render(<RouterProvider router={router} />);
  return router;
}
