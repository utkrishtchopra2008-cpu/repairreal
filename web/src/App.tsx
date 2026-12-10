import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './state/AuthContext'
import { ProductProvider } from './state/ProductContext'
import { AssessmentProvider } from './state/AssessmentContext'
import Layout from './components/Layout'
import { Spinner } from './components/ui'
import AuthPage from './pages/AuthPage'
import ExplorePage from './pages/ExplorePage'
import DiagnosePage from './pages/DiagnosePage'
import RepairPage from './pages/RepairPage'
import PassportListPage from './pages/PassportListPage'
import PassportDetailPage from './pages/PassportDetailPage'
import TransferPage from './pages/TransferPage'
import StatusPage from './pages/StatusPage'

function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <div className="page row muted"><Spinner /> Checking your session…</div>
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  return <Outlet />
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ProductProvider>
          <AssessmentProvider>
            <Routes>
              <Route path="/login" element={<AuthPage mode="login" />} />
              <Route path="/signup" element={<AuthPage mode="signup" />} />
              <Route path="/transfer/:token" element={<TransferPage />} />
              <Route element={<RequireAuth />}>
                <Route element={<Layout />}>
                  <Route path="/explore" element={<ExplorePage />} />
                  <Route path="/diagnose" element={<DiagnosePage />} />
                  <Route path="/repair" element={<RepairPage />} />
                  <Route path="/passport" element={<PassportListPage />} />
                  <Route path="/passport/:id" element={<PassportDetailPage />} />
                  <Route path="/status" element={<StatusPage />} />
                </Route>
              </Route>
              <Route path="*" element={<Navigate to="/explore" replace />} />
            </Routes>
          </AssessmentProvider>
        </ProductProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
