import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CLINICAL_STAFF_ROLES, SCREENING_ALLOWED_ROLES, USER_ROLES } from './constants/clinical.js';
import { ActivePatientProvider } from './context/ActivePatientContext.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { NotificationProvider } from './context/NotificationContext.jsx';
import { AppLayout } from './components/layout/AppLayout.jsx';
import { NotificationStack } from './components/common/NotificationStack.jsx';
import { LoadingSkeleton } from './components/common/StateFeedback.jsx';
import { ProtectedRoute } from './routes/ProtectedRoute.jsx';
import './styles/index.css';
import './styles/theme-premium.css';
import { LoginPage } from './pages/auth/LoginPage.jsx';
import { RegisterPage } from './pages/auth/RegisterPage.jsx';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage.jsx';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage.jsx';

const DashboardPage = lazy(() =>
  import('./pages/dashboard/DashboardPage.jsx').then((m) => ({ default: m.DashboardPage }))
);
const PatientsPage = lazy(() =>
  import('./pages/patients/PatientsPage.jsx').then((m) => ({ default: m.PatientsPage }))
);
const PatientDetailPage = lazy(() =>
  import('./pages/patients/PatientDetailPage.jsx').then((m) => ({ default: m.PatientDetailPage }))
);
const NewScreeningPage = lazy(() =>
  import('./pages/screening/NewScreeningPage.jsx').then((m) => ({ default: m.NewScreeningPage }))
);
const BatchScreeningPage = lazy(() =>
  import('./pages/screening/BatchScreeningPage.jsx').then((m) => ({ default: m.BatchScreeningPage }))
);
const ScreeningHistoryPage = lazy(() =>
  import('./pages/history/ScreeningHistoryPage.jsx').then((m) => ({
    default: m.ScreeningHistoryPage,
  }))
);
const ScreeningDetailPage = lazy(() =>
  import('./pages/history/ScreeningDetailPage.jsx').then((m) => ({
    default: m.ScreeningDetailPage,
  }))
);
const DoctorReviewPage = lazy(() =>
  import('./pages/doctor-review/DoctorReviewPage.jsx').then((m) => ({ default: m.DoctorReviewPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/reports/ReportsPage.jsx').then((m) => ({ default: m.ReportsPage }))
);
const AnalyticsPage = lazy(() =>
  import('./pages/analytics/AnalyticsPage.jsx').then((m) => ({ default: m.AnalyticsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/settings/SettingsPage.jsx').then((m) => ({ default: m.SettingsPage }))
);
const AssistantPage = lazy(() =>
  import('./pages/assistant/AssistantPage.jsx').then((m) => ({ default: m.AssistantPage }))
);

function RouteFallback() {
  return (
    <div className="py-8">
      <LoadingSkeleton rows={6} />
    </div>
  );
}

export function App() {
  return (
    <NotificationProvider>
      <AuthProvider>
        <ActivePatientProvider>
          <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/dashboard" replace />} />
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="patients" element={<PatientsPage />} />
                <Route path="patients/:patientId" element={<PatientDetailPage />} />
                <Route
                  path="screenings/new"
                  element={
                    <ProtectedRoute allowedRoles={SCREENING_ALLOWED_ROLES}>
                      <NewScreeningPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="screenings/batch"
                  element={
                    <ProtectedRoute allowedRoles={SCREENING_ALLOWED_ROLES}>
                      <BatchScreeningPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="screenings/:screeningId" element={<ScreeningDetailPage />} />
                <Route path="history" element={<ScreeningHistoryPage />} />
                <Route
                  path="reviews"
                  element={
                    <ProtectedRoute allowedRoles={[USER_ROLES.DOCTOR, USER_ROLES.ADMIN]}>
                      <DoctorReviewPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="reports/:reportId" element={<ReportsPage />} />
                <Route path="assistant" element={<AssistantPage />} />
                <Route
                  path="analytics"
                  element={
                    <ProtectedRoute allowedRoles={[...CLINICAL_STAFF_ROLES, USER_ROLES.RESEARCHER]}>
                      <AnalyticsPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Route>
            </Routes>
          </Suspense>
          <NotificationStack />
        </BrowserRouter>
        </ActivePatientProvider>
      </AuthProvider>
    </NotificationProvider>
  );
}

export default App;
