import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from './hooks/useTheme'
import { AuthProvider } from './hooks/useAuth'
import { ToastProvider } from './components/ui/Toast'
import { AppShell } from './components/layout/AppShell'
import { RequireAdmin, RequireAuth, Splash } from './components/layout/Guards'
import { LoginPage } from './features/auth/LoginPage'
import { HomePage } from './features/dashboard/HomePage'
import { PwaManager } from './features/pwa/PwaManager'

// Less-used screens load on demand to keep the first load small.
const ChangePinPage = lazy(() => import('./features/auth/ChangePinPage'))
const EntryPage = lazy(() => import('./features/entry/EntryPage'))
const StatementsPage = lazy(() => import('./features/statements/StatementsPage'))
const StatementDetailPage = lazy(() => import('./features/statements/StatementDetailPage'))
const PrintPage = lazy(() => import('./features/statements/PrintPage'))
const LabourersPage = lazy(() => import('./features/labourers/LabourersPage'))
const UsersPage = lazy(() => import('./features/admin/UsersPage'))
const RatesPage = lazy(() => import('./features/admin/RatesPage'))
const RoadsPage = lazy(() => import('./features/admin/RoadsPage'))
const ActivityPage = lazy(() => import('./features/admin/ActivityPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const UiDemoPage = import.meta.env.DEV ? lazy(() => import('./features/dev/UiDemoPage')) : null

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <PwaManager />
            <Suspense fallback={<Splash />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                {UiDemoPage && <Route path="/dev/ui" element={<UiDemoPage />} />}

                <Route element={<RequireAuth />}>
                  <Route path="/change-pin" element={<ChangePinPage />} />
                  <Route path="/statements/:id/print" element={<PrintPage />} />

                  <Route element={<AppShell />}>
                    <Route index element={<HomePage />} />
                    <Route path="/entry" element={<EntryPage />} />
                    <Route path="/statements" element={<StatementsPage />} />
                    <Route path="/statements/:id" element={<StatementDetailPage />} />
                    <Route path="/labourers" element={<LabourersPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route element={<RequireAdmin />}>
                      <Route path="/admin" element={<Navigate to="/admin/users" replace />} />
                      <Route path="/admin/users" element={<UsersPage />} />
                      <Route path="/admin/rates" element={<RatesPage />} />
                      <Route path="/admin/roads" element={<RoadsPage />} />
                      <Route path="/admin/activity" element={<ActivityPage />} />
                    </Route>
                  </Route>
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  )
}
