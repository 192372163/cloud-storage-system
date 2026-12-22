import StoragePlans from './StoragePlans';
import { uploadStatus } from '../utils/uploadStatus';
import { searchTarget } from '../utils/driveSearch';
import { useEffect, useMemo, useRef, useState } from 'react';
import DriveAssistant from './DriveAssistant';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import {
  Activity, Cloud, Clock3, Copy, Files, HardDrive, LayoutGrid, List, LogOut, Menu,
  MonitorUp, Moon, Search, Share2, ShieldCheck, Star, Sun, Trash2, Upload, X, BarChart3
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { VoiceLockProvider, useVoiceLock } from '../context/VoiceLockContext';
import VoiceGate from './VoiceGate';
import { useProfile } from '../hooks/useDrive';
import { useUpload } from '../hooks/useUpload';
import { formatBytes } from '../utils/format';
import { BackgroundButton } from './Backgrounds';

const navigation = [
  { label: 'Dashboard', href: '/dashboard', icon: BarChart3 },
  { label: 'My Drive', href: '/drive', icon: HardDrive },
  { label: 'Starred', href: '/starred', icon: Star },
  { label: 'Recent', href: '/recent', icon: Clock3 },
  { label: 'Shared with me', href: '/shared-with-me', icon: Share2 },
  { label: 'AI Search', href: '/ai-search', icon: Search },
  { label: 'Duplicates', href: '/duplicates', icon: Copy },
  { label: 'Activity', href: '/activity', icon: Activity },
  { label: 'Screen Share', href: '/screen-share', icon: MonitorUp },
  { label: 'Trash', href: '/trash', icon: Trash2 }
];

export default function ProtectedLayout() {
  const { user } = useAuth();
  const { data: profile } = useProfile();
  const userName = profile?.name || user?.displayName || user?.email?.split('@')[0] || 'Your account';
  return (
    <VoiceLockProvider key={user?.uid ?? 'guest'} userName={userName}>
      <ProtectedLayoutInner />
    </VoiceLockProvider>
  );
}

function ProtectedLayoutInner() {
  const { user, logout } = useAuth();
  const { voiceVerified } = useVoiceLock();
  const { data: profile, error: profileError, isLoading: loadingProfile, isFetching, refetch } = useProfile();
  const drive = useRef(null);
  const { folderId } = useParams();
  const [plansOpen, setPlansOpen] = useState(false);
  const { uploads, startUploads, cancel, clearCompleted } = useUpload(folderId, profile, setPlansOpen);
  useEffect(() => {
    const until = profile?.storagePlan?.until;
    if (!until || until <= Date.now()) return;
    let timer;
    const schedule = () => {
      const remaining = until - Date.now();
      if (remaining <= 0) return void refetch();
      timer = window.setTimeout(schedule, Math.min(remaining + 500, 2147483647));
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [profile, refetch]);
  const { getRootProps, getInputProps, open, isDragActive } = useDropzone({
    noClick: true,
    noKeyboard: true,
    disabled: !voiceVerified,
    onDrop: startUploads
  });
  const location = useLocation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [view, setView] = useState(() => localStorage.getItem('cloudspace-view') || 'grid');
  const [theme, setTheme] = useState(() => localStorage.getItem('cloudspace-theme') || 'light');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('cloudspace-theme', theme);
  }, [theme]);

  const pendingSearch = useRef(null);
  useEffect(() => {
    setSearch(['/search', '/ai-search'].includes(location.pathname)
      ? new URLSearchParams(location.search).get('q') || '' : '');
    return () => window.clearTimeout(pendingSearch.current);
  }, [location.pathname, location.search]);

  const changeSearch = (value, immediate = false) => {
    setSearch(value);
    window.clearTimeout(pendingSearch.current);
    const target = searchTarget(location.pathname, value);
    if (target === location.pathname + location.search) return;
    if (immediate) navigate(target);
    else pendingSearch.current = window.setTimeout(() => navigate(target), 300);
  };

  const used = profile?.storageUsed;
  const limit = profile?.storageLimit;
  const percent = profile ? Math.min(100, Math.round((used / limit) * 100)) : null;
  const profileStatus = profileError?.response?.status;
  const userName = profile?.name || user?.displayName || user?.email?.split('@')[0] || 'Your account';
  const initials = useMemo(() => userName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase(), [userName]);

  const changeView = (nextView) => {
    setView(nextView);
    localStorage.setItem('cloudspace-view', nextView);
  };

  const handleLogout = async () => {
    try { await logout(); }
    catch (error) { toast.error(getErrorMessage(error)); }
  };

  const sideBar = (
    <aside className={`sidebar overflow-y-auto ${mobileOpen ? 'sidebar-open' : ''}`}>
      <div className="flex items-center justify-between px-6 pb-8 pt-7">
        <button type="button" className="brand-lockup" onClick={() => navigate('/drive')} aria-label="Cloudspace home">
          <span className="brand-mark"><Cloud size={21} fill="currentColor" /></span>
          <span>cloud<span className="font-normal text-slate-400">space</span></span>
        </button>
        <button type="button" className="icon-button lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={19} /></button>
      </div>
      <div className="px-4">
        <button type="button" className="upload-button w-full" onClick={open} disabled={!voiceVerified}>
          <Upload size={17} strokeWidth={2.2} /> Upload files
        </button>
      </div>
      <nav className="mt-8 space-y-1 px-3" aria-label="Main navigation">
        {navigation.map(({ label, href, icon: Icon }) => {
          const active = location.pathname === href || (href === '/drive' && location.pathname.startsWith('/drive/'));
          return (
            <button key={href} type="button" onClick={() => { navigate(href); setMobileOpen(false); }} className={`nav-link ${active ? 'nav-link-active' : ''}`}>
              <Icon size={18} strokeWidth={active ? 2.2 : 1.8} /><span>{label}</span>
              {href === '/trash' && <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">30 days</span>}
            </button>
          );
        })}
      </nav>
      <div className="sidebar-bottom">
        <div className="storage-card">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-700"><HardDrive size={15} /> Storage</span>
            <span className="text-[11px] font-medium text-slate-400">{profile ? percent + '%' : '—'}</span>
          </div>
          {profile && <div className="storage-track mt-3"><span style={{ width: `${percent}%` }} /></div>}
          <div aria-live="polite" className="mt-2 text-[11px] text-slate-500">
            {profile && <p>{profileError && 'Last known usage · '}{formatBytes(used)} of {formatBytes(limit)} used</p>}
            {profile && <button type="button" className="mt-2 font-semibold text-brand-600" onClick={() => { setMobileOpen(false); setPlansOpen(true); }}>
              {used >= limit ? 'Storage full · Upgrade' : profile.storagePlan?.until > Date.now() ? 'Manage storage' : 'Upgrade storage'}
            </button>}
            {!profile && isFetching && <p>Checking storage…</p>}
            {profileError && !isFetching && <>
              <p className="text-rose-600">{profileStatus === 401 || profileError.code?.startsWith('auth/')
                ? 'Please sign out and sign in again.'
                : profileStatus === 429 ? 'Please wait a minute before retrying.'
                : 'Unable to refresh storage.'}</p>
              <button type="button" className="mt-1 font-semibold text-brand-600" onClick={() => refetch()}>Retry</button>
            </>}
          </div>
        </div>
        <div className="mt-5 flex items-center gap-3 rounded-xl px-2 py-2">
          <span className="avatar">{initials}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-slate-700">{userName}</span><span className="block truncate text-[11px] text-slate-400">{user?.email}</span></span>
          <button type="button" className="icon-button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button>
          <button type="button" className="icon-button" aria-label="Sign out" onClick={handleLogout}><LogOut size={16} /></button>
        </div>
      </div>
    </aside>
  );

  return (
    <div {...getRootProps({ className: 'app-shell' })}>
      <input {...getInputProps()} aria-label="Upload files" />
      {sideBar}
      {mobileOpen && <button className="mobile-backdrop lg:hidden" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <div className="main-panel">
        <header className="topbar">
          <button type="button" className="icon-button -ml-2 lg:hidden" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={20} /></button>
          <div className="search-box">
            <Search size={17} className="shrink-0 text-slate-400" />
            <input value={search} onChange={event => changeSearch(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) changeSearch(event.currentTarget.value, true);
              }}
              placeholder={location.pathname === '/ai-search' ? 'Search names and saved summaries' : 'Search files and folders'}
              aria-label={location.pathname === '/ai-search' ? 'Search names and saved summaries' : 'Search files and folders'} />
            <kbd className="hidden sm:inline-flex">⌘ K</kbd>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <DriveAssistant key={user.uid} userId={user.uid} drive={drive} name={userName} ready={!loadingProfile} />
            <BackgroundButton compact />
            <div className="view-switch hidden sm:flex" aria-label="Display mode">
              <button type="button" aria-label="Grid view" aria-pressed={view === 'grid'} onClick={() => changeView('grid')} className={view === 'grid' ? 'view-active' : ''}><LayoutGrid size={16} /></button>
              <button type="button" aria-label="List view" aria-pressed={view === 'list'} onClick={() => changeView('list')} className={view === 'list' ? 'view-active' : ''}><List size={17} /></button>
            </div>
            <button type="button" className="icon-button hidden sm:inline-grid" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
            <div className="relative">
              <button type="button" className="avatar avatar-top" onClick={() => setUserMenuOpen(!userMenuOpen)} aria-label="Open account menu" aria-expanded={userMenuOpen}>{initials}</button>
              {userMenuOpen && <div className="user-menu"><p className="truncate px-3 py-2 text-xs font-semibold text-slate-600">{user?.email}</p><button type="button" onClick={handleLogout}><LogOut size={15} /> Sign out</button></div>}
            </div>
          </div>
        </header>
        <main className="page-content">
          {profile && used >= limit && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
            Storage full. Free up space or add monthly storage.
            <button className="btn-primary" onClick={() => setPlansOpen(true)}>Upgrade storage</button>
          </div>}
          <Outlet context={{ view, changeView, onUpload: open, profile, drive }} /></main>
      </div>
      {plansOpen && profile && <StoragePlans key={user.uid} uid={user.uid} profile={profile} refresh={refetch} close={() => setPlansOpen(false)} />}
      {isDragActive && <div className="drop-overlay"><div className="drop-overlay-card"><Upload size={28} /><strong>Drop to upload</strong><span>Your files will be added to this folder</span></div></div>}
      {uploads.length > 0 && <UploadTray uploads={uploads} cancel={cancel} clearCompleted={clearCompleted} />}
      <VoiceGate userName={userName} onLogout={handleLogout} />
    </div>
  );
}

function UploadTray({ uploads, cancel, clearCompleted }) {
  const active = uploads.filter((item) => item.status === 'uploading').length;
  return (
    <section className="upload-tray" aria-label="Upload progress">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <div><p className="text-sm font-semibold text-ink">{uploadStatus(uploads)}</p><p className="text-[11px] text-slate-400">{uploads.length} file{uploads.length === 1 ? '' : 's'}</p></div>
        {!active && <button type="button" className="text-xs font-semibold text-brand-600 hover:text-brand-700" onClick={clearCompleted}>Clear</button>}
      </div>
      <div className="max-h-60 overflow-y-auto p-2">
        {uploads.map((item) => <div key={item.id} className="upload-row">
          <Files size={16} className="shrink-0 text-slate-400" />
          <div className="min-w-0 flex-1"><div className="flex justify-between gap-2"><span className="truncate text-xs font-medium text-slate-700">{item.name}</span><span className="text-[10px] text-slate-400">{item.status === 'uploading' ? `${item.progress}%` : item.status}</span></div>
            <div className="storage-track mt-2"><span className={item.status === 'error' ? 'bg-rose-400' : ''} style={{ width: `${item.progress}%` }} /></div>
            {item.error && <p className="mt-1 break-words text-xs text-rose-600" title={item.error}>{item.error}</p>}
          </div>
          {item.status === 'uploading' && <button type="button" className="icon-button h-7 w-7" aria-label={`Cancel ${item.name}`} onClick={() => cancel(item.id)}><X size={14} /></button>}
        </div>)}
      </div>
    </section>
  );
}
