import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import ProtectedLayout from './components/Layout';
import { AuthPage } from './pages/AuthPages';
import InvitationPage from './pages/InvitationPage';
import DrivePage, { PublicSharePage } from './pages/DrivePages';
import { EmptyState } from './components/UI';
import { Cloud } from 'lucide-react';
import ScreenSharePage, { ScreenShareViewerPage } from './pages/ScreenSharePage';
import WorkspaceDashboard from './pages/WorkspaceDashboard';

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="grid min-h-screen place-items-center bg-mist"><span className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

function NotFound() {
  return <div className="public-page"><EmptyState icon={Cloud} title="We can’t find that page" message="The page may have moved, or the link may be incorrect." action={<a href="/drive" className="btn-primary">Back to My Drive</a>} /></div>;
}

export default function App() {
  return <Routes>
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route path="/invite/:token" element={<InvitationPage />} />
    <Route path="/s/:token" element={<PublicSharePage />} />
    <Route path="/watch" element={<ScreenShareViewerPage />} />
    <Route path="/" element={<Navigate to="/drive" replace />} />
    <Route element={<RequireAuth><ProtectedLayout /></RequireAuth>}>
      <Route path="/drive" element={<DrivePage />} />
      <Route path="/drive/folder/:folderId" element={<DrivePage />} />
      <Route path="/starred" element={<DrivePage />} />
      <Route path="/recent" element={<DrivePage />} />
      <Route path="/trash" element={<DrivePage />} />
      <Route path="/shared-with-me" element={<DrivePage />} />
      <Route path="/search" element={<DrivePage />} />
      <Route path="/ai-search" element={<DrivePage />} />
      <Route path="/duplicates" element={<DrivePage />} />
      <Route path="/activity" element={<DrivePage />} />
      <Route path="/dashboard" element={<WorkspaceDashboard />} />
      <Route path="/screen-share" element={<ScreenSharePage />} />
    </Route>
    <Route path="*" element={<NotFound />} />
  </Routes>;
}
