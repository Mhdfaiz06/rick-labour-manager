import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from './hooks/useTheme'
import { AuthProvider } from './hooks/useAuth'
import { ToastProvider } from './components/ui/Toast'
import { AppShell } from './components/layout/AppShell'
import { NotForDeveloper, RequireAdmin, RequireAuth, RequireDeveloper, Splash } from './components/layout/Guards'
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
const PlansPage = lazy(() => import('./features/admin/PlansPage'))
const NotificationsPage = lazy(() => import('./features/notifications/NotificationsPage'))
const MarkAttendancePage = lazy(() => import('./features/attendance/MarkAttendancePage'))
const LiveAttendancePage = lazy(() => import('./features/attendance/LiveAttendancePage'))
const BillingPage = lazy(() => import('./features/attendance/BillingPage'))
const AttendanceHistoryPage = lazy(() => import('./features/attendance/AttendanceHistoryPage'))
const RoadsPage = lazy(() => import('./features/admin/RoadsPage'))
const ActivityPage = lazy(() => import('./features/admin/ActivityPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const HelpPage = lazy(() => import('./features/help/HelpPage'))
const ReportPage = lazy(() => import('./features/help/ReportPage'))
const MyReportsPage = lazy(() => import('./features/help/MyReportsPage'))
// Developer (system) dashboard: only ever downloaded by the developer.
const DevLayout = lazy(() => import('./features/developer/DevLayout'))
const DevOverviewPage = lazy(() => import('./features/developer/OverviewPage'))
const DevUsersPage = lazy(() => import('./features/developer/DevUsersPage'))
const DevDataPage = lazy(() => import('./features/developer/DataPage'))
const DevEntriesPage = lazy(() => import('./features/developer/EntriesPage'))
const DevAttendancePage = lazy(() => import('./features/developer/DevAttendancePage'))
const DevActivityPage = lazy(() => import('./features/developer/DevActivityPage'))
const DevReportsPage = lazy(() => import('./features/developer/DevReportsPage'))
const DevReportPage = lazy(() => import('./features/developer/DevReportPage'))
const DevAuditPage = lazy(() => import('./features/developer/DevAuditPage'))
const DevAccountPage = lazy(() => import('./features/developer/AccountPage'))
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
                  <Route element={<NotForDeveloper />}>
                    <Route path="/change-pin" element={<ChangePinPage />} />
                  </Route>
                  <Route path="/statements/:id/print" element={<PrintPage />} />

                  <Route element={<AppShell />}>
                    <Route index element={<HomePage />} />
                    <Route path="/entry" element={<EntryPage key="weekly" />} />
                    <Route path="/entry/daily" element={<EntryPage key="daily" type="daily" />} />
                    <Route path="/notifications" element={<NotificationsPage />} />
                    <Route path="/attendance/mark" element={<MarkAttendancePage />} />
                    <Route path="/attendance/live" element={<LiveAttendancePage />} />
                    <Route path="/attendance/bill" element={<BillingPage />} />
                    <Route path="/attendance" element={<AttendanceHistoryPage />} />
                    <Route path="/statements" element={<StatementsPage />} />
                    <Route path="/statements/:id" element={<StatementDetailPage />} />
                    <Route path="/labourers" element={<LabourersPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/help" element={<HelpPage />} />
                    <Route path="/help/report" element={<ReportPage />} />
                    <Route path="/help/reports" element={<MyReportsPage />} />
                    <Route element={<RequireAdmin />}>
                      <Route path="/admin" element={<Navigate to="/admin/users" replace />} />
                      <Route path="/admin/users" element={<UsersPage />} />
                      <Route path="/admin/plans" element={<PlansPage />} />
                      <Route path="/admin/rates" element={<Navigate to="/admin/plans" replace />} />
                      <Route path="/admin/roads" element={<RoadsPage />} />
                      <Route path="/admin/activity" element={<ActivityPage />} />
                    </Route>
                    <Route element={<RequireDeveloper />}>
                      <Route path="/developer" element={<DevLayout />}>
                        <Route index element={<DevOverviewPage />} />
                        <Route path="users" element={<DevUsersPage />} />
                        <Route path="data" element={<DevDataPage />} />
                        <Route path="data/:table" element={<DevDataPage />} />
                        <Route path="entries" element={<DevEntriesPage />} />
                        <Route path="attendance" element={<DevAttendancePage />} />
                        <Route path="reports" element={<DevReportsPage />} />
                        <Route path="reports/:id" element={<DevReportPage />} />
                        <Route path="activity" element={<DevActivityPage />} />
                        <Route path="audit" element={<DevAuditPage />} />
                        <Route path="account" element={<DevAccountPage />} />
                      </Route>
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
