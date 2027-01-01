# Frontend

The Trajectory web app: React, TypeScript and Vite, with Radix Themes and CSS modules. The charts are SVG components in `src/shared/components/charts/`, not a library.

[CONTRIBUTING.md](../CONTRIBUTING.md) explains how to set up a development copy.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 5017. It passes `/api` to `http://localhost:5018`. |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the build |
| `npm run test:run` | Run the tests once. `npm test` keeps watching. |
| `npm run test:e2e` | Open every page in Chromium: accessibility, size of the controls, phone and desktop, light and dark. Needs `npm run build` here and in `backend`, `npx playwright install chromium`, and the address of an empty database in `E2E_DATABASE_URL`. |
| `npm run lint` | ESLint |

## Where things go

| Folder | What is in it |
|---|---|
| `src/app/` | Layout, navigation, search, and the home and error pages |
| `src/features/<area>/` | One area each: visits, illnesses, people, family, settings and so on, with its pages, components and hooks |
| `src/shared/` | Components, hooks, helpers and styles that more than one feature uses |
| `src/contexts/` | State the whole app needs: session, health data, permissions, theme |

Imports can use `@/`, `@features/`, `@shared/` and `@lib/` (which is `src/shared/lib/`).

`App.tsx` loads each page with `lazy()`, straight from its file, so it becomes its own chunk.

## Forms

Adding, editing and confirming happen in windows over the page, built from `FormDialog` and `ConfirmDialog` in `src/shared/components/`. They ask before throwing away changes, show errors in the window and give the focus back to what opened them. Only single switches and choices that save at once sit on the page itself.

The visit, illness and person forms have their own addresses, such as `/visits/12/edit`. `useEditorLocation` finds the page to show behind them.

## Styles

Colors, spacing and type sizes are CSS variables in `src/shared/styles/tokens.css`. Use them instead of fixed values, so light mode, dark mode and the accent colors keep working. Styles for one component go in a `.module.css` file next to it.

Check changes at phone width and in both themes.

## Offline

`vite-plugin-pwa` builds a service worker that stores the app and recent `GET` responses. It is off in development. To try it, run `npm run build` and serve the result from the backend with `FRONTEND_DIR`. A new version waits for the user to accept it, so it doesn't interrupt a half-filled form.
