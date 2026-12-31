import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { Layout } from './app/components';
import { useAuth } from './contexts/AuthContext';
import EditorRoute from './shared/components/EditorRoute';
import ErrorBoundary from './shared/components/ErrorBoundary';
import LoadingSpinner from './shared/components/LoadingSpinner';
import AdminRoute from './features/auth/components/AdminRoute';
import ProtectedRoute from './features/auth/components/ProtectedRoute';

/**
 * Lazy-load all route components — each becomes its own chunk.
 * Import directly from page files (not feature barrels) so lazy chunks stay tight.
 */
const LoginPage = lazy(() => import('./features/auth/components/LoginPage'));
const SignupPage = lazy(() => import('./features/auth/components/SignupPage'));
const InvitePage = lazy(() => import('./features/auth/components/InvitePage'));
const OAuthCallbackPage = lazy(() => import('./features/auth/components/OAuthCallbackPage'));
const HomePage = lazy(() => import('./app/home/pages/HomePage'));
const VisitsPage = lazy(() => import('./features/visits/pages/VisitsPage'));
const IllnessesPage = lazy(() => import('./features/illnesses/pages/IllnessesPage'));
const TrendsPage = lazy(() => import('./features/medical/pages/TrendsPage'));
const AddPersonPage = lazy(() => import('./features/people/pages/AddPersonPage'));
const PersonDetailPage = lazy(() => import('./features/people/pages/PersonDetailPage'));
const EditPersonPage = lazy(() => import('./features/people/pages/EditPersonPage'));
const AddVisitPage = lazy(() => import('./features/visits/pages/AddVisitPage'));
const VisitDetailPage = lazy(() => import('./features/visits/pages/VisitDetailPage'));
const EditVisitPage = lazy(() => import('./features/visits/pages/EditVisitPage'));
const AddIllnessPage = lazy(() => import('./features/illnesses/pages/AddIllnessPage'));
const IllnessDetailPage = lazy(() => import('./features/illnesses/pages/IllnessDetailPage'));
const EditIllnessPage = lazy(() => import('./features/illnesses/pages/EditIllnessPage'));
const SettingsPage = lazy(() => import('./features/settings/pages/SettingsPage'));
const AdminPage = lazy(() => import('./features/admin/pages/AdminPage'));
const NotFoundPage = lazy(() => import('./app/errors/pages/NotFoundPage'));

function LayoutRoute() {
  // The key starts afresh when someone else signs in, so nothing loaded before is shown to them
  return (
    <Layout key={useAuth().user?.id}>
      <Outlet />
    </Layout>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<LoadingSpinner />}>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<SignupPage />} />
          <Route path="/invite" element={<InvitePage />} />
          <Route path="/auth/oauth/complete" element={<OAuthCallbackPage />} />

          {/* Protected routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/welcome" element={<Navigate to="/" replace />} />

            <Route element={<LayoutRoute />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/visits" element={<VisitsPage />} />
              <Route path="/illnesses" element={<IllnessesPage />} />
              <Route path="/trends" element={<TrendsPage />} />
              <Route path="/people/:id" element={<PersonDetailPage />} />
              <Route path="/visits/:id" element={<VisitDetailPage />} />
              <Route path="/illnesses/:id" element={<IllnessDetailPage />} />
              <Route element={<EditorRoute />}>
                <Route path="/people/new" element={<AddPersonPage />} />
                <Route path="/people/:id/edit" element={<EditPersonPage />} />
                <Route path="/visits/new" element={<AddVisitPage />} />
                <Route path="/people/:personId/visits/new" element={<AddVisitPage />} />
                <Route path="/visits/:id/edit" element={<EditVisitPage />} />
                <Route path="/illnesses/new" element={<AddIllnessPage />} />
                <Route path="/illnesses/:id/edit" element={<EditIllnessPage />} />
              </Route>
              <Route path="/family" element={<Navigate to="/settings/family" replace />} />
              <Route path="/settings" element={<Navigate to="/settings/family" replace />} />
              <Route path="/settings/:tab" element={<SettingsPage />} />
              <Route path="/admin/*" element={<AdminRoute><AdminPage /></AdminRoute>} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export default App;
