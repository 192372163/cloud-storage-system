import { BackgroundButton } from '../components/Backgrounds';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Cloud, Eye, EyeOff, FileText, Folder, Image, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { firebaseConfigured } from '../firebase';
import { clearAuthReturnTo, getAuthErrorMessage, getStoredAuthReturnTo, isEmbeddedFrame } from '../utils/auth';

export function AuthPage({ mode }) {
  const registerMode = mode === 'register';
  const { user, loading, signIn, register, sendVerificationEmail, signInWithGoogle, redirectError, clearRedirectError } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const from = location.state?.from;
  const returnTo = from?.pathname
    ? from.pathname + (from.search || '') + (from.hash || '')
    : getStoredAuthReturnTo('/drive');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);

  useEffect(() => {
    if (redirectError) {
      setGoogleError(redirectError);
      clearRedirectError();
    }
  }, [redirectError, clearRedirectError]);

  useEffect(() => {
    if (!loading && user) clearAuthReturnTo();
  }, [loading, user]);

  if (loading) return <AuthLoading />;
  if (user) return <Navigate to={returnTo} replace />;

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (registerMode) {
        const credential = await register(name.trim(), email.trim(), password);
        if (returnTo.startsWith('/invite/')) await sendVerificationEmail(credential.user);
      }
      else await signIn(email.trim(), password);
      navigate(returnTo, { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setGoogleError('');
    setBusy(true);
    try {
      // The auth observer updates user before Navigate enters a protected route.
      await signInWithGoogle(returnTo);
    } catch (error) {
      setGoogleError(getAuthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <BackgroundButton />
      <div className="auth-art">
        <div className="auth-brand"><span className="brand-mark brand-mark-light"><Cloud size={21} fill="currentColor" /></span><span>cloud<span>space</span></span></div>
        <div className="auth-art-copy">
          <span className="eyebrow text-blue-200">A calmer place for your files</span>
          <h1>Everything you need.<br /><span>Right where you left it.</span></h1>
          <p>Keep your important work close, organized, and ready to share — wherever the day takes you.</p>
          <div className="auth-preview" aria-hidden="true">
            <div className="auth-preview-head">
              <span><i /><i /><i /></span>
              <b>My workspace</b>
              <span className="auth-preview-avatar">AM</span>
            </div>
            <div className="auth-preview-body">
              <div className="auth-preview-sidebar">
                <span className="active" />
                <span />
                <span />
              </div>
              <div className="auth-preview-files">
                <div className="auth-preview-folder"><Folder size={18} fill="currentColor" /><span><b>Brand assets</b><small>24 files</small></span></div>
                <div className="auth-preview-folder"><Image size={17} /><span><b>Inspiration</b><small>18 files</small></span></div>
                <div className="auth-preview-document"><FileText size={18} /><span><b>Project brief.pdf</b><small>2.4 MB</small></span></div>
              </div>
            </div>
          </div>
        </div>
        <div className="auth-trust"><ShieldCheck size={15} /><span>Private, secure, and always yours</span></div>
      </div>
      <div className="auth-form-side">
        <div className="auth-form-wrap">
          <span className="eyebrow text-brand-600">{registerMode ? 'Get started for free' : 'Welcome back'}</span>
          <h2>{registerMode ? 'Create your account' : 'Sign in to Cloudspace'}</h2>
          <p className="auth-subtitle">{registerMode ? 'Your files deserve a home that feels like yours.' : 'Pick up right where you left off.'}</p>
          {!firebaseConfigured && <div className="config-notice" role="status">Firebase isn’t configured yet. Add your Firebase web app values to the <code>VITE_FIREBASE_*</code> settings in <code>.env</code>, then restart Vite.</div>}
          <button type="button" className="google-button" onClick={google} disabled={busy || !firebaseConfigured}><GoogleGlyph /> {busy ? 'Please wait…' : 'Continue with Google'}</button>
          {googleError && <p role="alert" className="mt-3 text-sm text-red-700">{googleError}</p>}
          {(googleError || isEmbeddedFrame()) && <div className="mt-3 text-sm text-slate-600">
            <a className="font-semibold text-brand-600 underline" href={returnTo} target="_blank" rel="noopener noreferrer">Open CloudSpace in a new tab</a>
            <p className="mt-1">You can also sign in below if you already have an email and password.</p>
          </div>}
          <div className="auth-divider"><span>or continue with email</span></div>
          <form onSubmit={submit} className="space-y-4">
            {registerMode && <label className="field-label">Full name<span className="input-wrap"><UserRound size={17} /><input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Alex Morgan" required maxLength={100} /></span></label>}
            <label className="field-label">Email address<span className="input-wrap"><Mail size={17} /><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required /></span></label>
            <label className="field-label">Password<span className="input-wrap"><LockKeyhole size={17} /><input type={showPassword ? 'text' : 'password'} autoComplete={registerMode ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" minLength={6} required /><button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
            {!registerMode && <button type="button" className="ml-auto block text-xs font-semibold text-brand-600 hover:underline" disabled={busy || !firebaseConfigured} onClick={() => setResetOpen(true)}>Forgot password?</button>}
            <button type="submit" className="btn-primary w-full justify-center py-3" disabled={busy || !firebaseConfigured}>{busy ? 'Please wait…' : registerMode ? 'Create account' : 'Sign in'}</button>
          </form>
          {resetOpen && <PasswordReset initialEmail={email} onClose={() => setResetOpen(false)} onSent={address => {
            setEmail(address);
            setPassword('');
            setShowPassword(false);
          }} />}
          <p className="mt-6 text-center text-sm text-slate-500">{registerMode ? 'Already have an account?' : 'New to Cloudspace?'}{' '}<Link className="font-semibold text-brand-600 hover:text-brand-700" to={registerMode ? '/login' : '/register'} state={location.state}>{registerMode ? 'Sign in' : 'Create an account'}</Link></p>
          <p className="mt-8 text-center text-[11px] leading-5 text-slate-400">By continuing, you agree to keep your account details secure.</p>
        </div>
      </div>
    </div>
  );
}

function PasswordReset({ initialEmail, onClose, onSent }) {
  const { requestPasswordReset } = useAuth();
  const dialog = useRef(null);
  const [address, setAddress] = useState(initialEmail);
  const [status, setStatus] = useState('ready');
  const [error, setError] = useState('');
  const sending = status === 'sending';
  const sent = status === 'sent';

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (sending) return;
    const recipient = address.trim();
    setError('');
    setStatus('sending');
    try {
      await requestPasswordReset(recipient);
      if (!dialog.current?.open) return;
      onSent(recipient);
      setStatus('sent');
    } catch (cause) {
      setStatus('ready');
      setError(cause.code === 'auth/invalid-email' ? 'Enter a valid email address.'
        : cause.code === 'auth/too-many-requests' ? 'Too many requests. Wait a few minutes before trying again.'
        : 'Unable to request a reset link. Check your connection and try again.');
    }
  }

  return <dialog ref={dialog} onClose={onClose} aria-labelledby="reset-heading"
    className="m-auto w-[min(420px,92vw)] rounded-2xl bg-white p-6 text-slate-800 shadow-xl backdrop:bg-slate-950/50">
    <h2 id="reset-heading" className="text-xl font-bold">{sent ? 'Check your email' : 'Reset your password'}</h2>
    {sent ? <div role="status" className="mt-3 space-y-3 text-sm leading-6 text-slate-600">
      <p>If an account exists for <strong className="break-all">{address.trim()}</strong>, look for a password reset link in your inbox or spam folder.</p>
      <p>Open the link, choose a new password, then return here to sign in.</p>
      <button type="button" className="font-semibold text-brand-600" onClick={() => setStatus('ready')}>Try another email</button>
    </div> : <form onSubmit={submit} className="mt-3 space-y-4">
      <p className="text-sm leading-6 text-slate-600">Enter the email address you used for CloudSpace. We'll send you a link to choose a new password.</p>
      <label className="field-label">Account email
        <span className="input-wrap"><Mail size={17} /><input autoFocus type="email" autoComplete="email" value={address} disabled={sending} onChange={event => setAddress(event.target.value)} placeholder="you@example.com" required /></span>
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full justify-center" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send reset link'}</button>
    </form>}
    <button type="button" className="mt-5 w-full text-sm font-semibold text-brand-600" onClick={() => dialog.current.close()}>Back to sign in</button>
  </dialog>;
}

function AuthLoading() {
  return <div className="grid min-h-screen place-items-center"><span className="spinner" /></div>;
}

function GoogleGlyph() {
  return <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94a11.05 11.05 0 0 1-4.8 7.24l7.73 5.99c4.51-4.17 7.11-10.31 7.11-17.7Z" /><path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.97 23.97 0 0 0 0 21.56l7.98-6.19Z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-5.99c-2.15 1.45-4.92 2.3-8.17 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" /></svg>;
}
