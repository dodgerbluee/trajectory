import React from 'react';
import ReactDOM from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { PreferencesProvider } from './contexts/PreferencesContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { FamilyPermissionsProvider } from './contexts/FamilyPermissionsContext';
import { OnboardingProvider } from './contexts/OnboardingContext';
import App from './App';
import './index.css';

// A data router, because only those can ask before leaving an unsaved form
const router = createBrowserRouter(
  [
    {
      path: '*',
      element: (
        <AuthProvider>
          <PreferencesProvider>
            <ThemeProvider>
              <FamilyPermissionsProvider>
                <OnboardingProvider>
                  <App />
                </OnboardingProvider>
              </FamilyPermissionsProvider>
            </ThemeProvider>
          </PreferencesProvider>
        </AuthProvider>
      ),
    },
  ],
  // Set at build time to serve the app from a path such as /trajectory
  { basename: import.meta.env.VITE_BASE_PATH || '/' }
);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);
