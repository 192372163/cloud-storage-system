import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Check, LogOut, Mail, RefreshCw } from 'lucide-react';
import { acceptShareInvitation } from '../api/shares';
import { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function InvitationPage() {
  const { token } = useParams();
  const location = useLocation();
  const { user, loading: authLoading, logout, refreshUser, sendVerificationEmail } = useAuth();
  const [result, setResult] = useState({ loading: false, error: '', accepted: null });
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const returnState = { from: { pathname: location.pathname } };

  useEffect(() => {
    if (!user?.emailVerified) return undefined;
    let active = true;
    setResult({ loading: true, error: '', accepted: null });
    acceptShareInvitation(token)
      .then((accepted) => {
        if (active) setResult({ loading: false, error: '', accepted });
      })
      .catch((error) => {
        if (active) setResult({ loading: false, error: getErrorMessage(error), accepted: null });
      });
    return () => { active = false; };
  }, [token, user, retry]);

  const sendVerification = async () => {
    try {
      await sendVerificationEmail(user);
      setNotice(`Verification email sent to ${user.email}.`);
    } catch (error) {
      setNotice(getErrorMessage(error));
    }
  };

  const checkVerification = async () => {
    try {
      await refreshUser();
      setNotice('');
      setRetry((count) => count + 1);
    } catch (error) {
      setNotice(getErrorMessage(error));
    }
  };

  const switchAccount = async () => {
    await logout();
    setResult({ loading: false, error: '', accepted: null });
  };

  return (
    <main className="public-page grid min-h-screen place-items-center p-5">
      <section className="w-full max-w-lg rounded-2xl border border-slate-100 bg-white p-7 text-center shadow-xl">
        {authLoading || result.loading
          ? <div className="flex flex-col items-center gap-3 py-8 text-sm text-slate-500"><span className="spinner" />Checking your invitation…</div>
          : result.accepted
            ? <>
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600"><Check size={24} /></span>
              <h1 className="mt-4 text-xl font-bold text-ink">Invitation accepted</h1>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                You now have {result.accepted.permission} access to {result.accepted.resourceType} “{result.accepted.resourceName}”.
              </p>
              <Link to="/shared-with-me" className="btn-primary mt-6">Open shared files</Link>
            </>
            : !user
              ? <>
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-blue-50 text-brand-600"><Mail size={23} /></span>
                <h1 className="mt-4 text-xl font-bold text-ink">You’ve been invited to Cloudspace</h1>
                <p className="mt-2 text-sm leading-6 text-slate-500">Sign in or create an account using the email address that received this invitation. You’ll need to verify that email before access is granted.</p>
                <div className="mt-6 flex justify-center gap-3">
                  <Link to="/login" state={returnState} className="btn-secondary">Sign in</Link>
                  <Link to="/register" state={returnState} className="btn-primary">Create account</Link>
                </div>
              </>
              : !user.emailVerified
                ? <>
                  <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-50 text-amber-600"><Mail size={23} /></span>
                  <h1 className="mt-4 text-xl font-bold text-ink">Verify your email to continue</h1>
                  <p className="mt-2 text-sm leading-6 text-slate-500">We sent a verification message to {user.email}. Verify it, then return here to accept the invitation.</p>
                  {notice && <p className="mt-3 text-sm text-slate-600" role="status">{notice}</p>}
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <button type="button" className="btn-secondary" onClick={sendVerification}><Mail size={15} /> Resend verification</button>
                    <button type="button" className="btn-primary" onClick={checkVerification}><RefreshCw size={15} /> I’ve verified</button>
                  </div>
                </>
                : <>
                  <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-rose-50 text-rose-600"><Mail size={23} /></span>
                  <h1 className="mt-4 text-xl font-bold text-ink">Unable to accept invitation</h1>
                  <p className="mt-2 text-sm leading-6 text-rose-600" role="alert">{result.error || 'This invitation is invalid or has expired.'}</p>
                  <p className="mt-2 text-sm leading-6 text-slate-500">Make sure you’re signed in with the verified email address the invitation was sent to.</p>
                  <div className="mt-6 flex justify-center gap-3">
                    <button type="button" className="btn-secondary" onClick={() => setRetry((count) => count + 1)}><RefreshCw size={15} /> Try again</button>
                    <button type="button" className="btn-secondary" onClick={switchAccount}><LogOut size={15} /> Switch account</button>
                  </div>
                </>}
      </section>
    </main>
  );
}
