import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  updateProfile
} from 'firebase/auth';
import { auth, firebaseConfigured } from '../firebase';
import { consumeGoogleAttempt, getAuthErrorMessage, googleLogin, googleRedirectSupported, isEmbeddedFrame } from '../utils/auth';

const AuthContext = createContext(null);
const configurationMessage = 'Add your Firebase web app values to the VITE_FIREBASE_* settings in .env, then restart Vite.';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const queryClient = useQueryClient();
  const activeUid = useRef(null);
  const [loading, setLoading] = useState(true);
  const [redirectError, setRedirectError] = useState('');
  const redirectResult = useRef(null);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    // Strict Mode replays effects. Read the one-time redirect result only once.
    redirectResult.current ??= Promise.all([getRedirectResult(auth), auth.authStateReady()])
      .then(([result]) => result);
    redirectResult.current.then((result) => {
      if (active && consumeGoogleAttempt() && !result?.user && !auth.currentUser) {
        setRedirectError('The previous sign-in did not finish. Select Continue with Google to try again in a popup.');
      }
    }).catch((error) => {
      if (!active) return;
      consumeGoogleAttempt();
      setRedirectError(getAuthErrorMessage(error));
    });
    // Only the auth observer decides when session restoration has finished.
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      const uid = nextUser?.uid ?? null;
      if (activeUid.current !== null && activeUid.current !== uid) queryClient.clear();
      activeUid.current = uid;
      if (nextUser) setRedirectError('');
      setUser(nextUser);
      setLoading(false);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [queryClient]);

  const value = useMemo(() => ({
    user,
    loading,
    redirectError,
    clearRedirectError: () => setRedirectError(''),
    requestPasswordReset: async (email) => {
      if (!firebaseConfigured) throw new Error(configurationMessage);
      try {
        await sendPasswordResetEmail(auth, email, { url: window.location.origin + '/login' });
      } catch (error) {
        // Keep the same confirmation for unknown and registered addresses.
        if (error.code !== 'auth/user-not-found') throw error;
      }
    },
    signIn: (email, password) => {
      if (!firebaseConfigured) throw new Error(configurationMessage);
      return signInWithEmailAndPassword(auth, email, password);
    },
    register: async (name, email, password) => {
      if (!firebaseConfigured) throw new Error(configurationMessage);
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName: name });
      return credential;
    },
    sendVerificationEmail: (targetUser = user) => {
      if (!targetUser) throw new Error('Sign in before requesting email verification.');
      return sendEmailVerification(targetUser);
    },
    refreshUser: async () => {
      if (!auth?.currentUser) throw new Error('Sign in before refreshing your account.');
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setUser(auth.currentUser);
      return auth.currentUser;
    },
    signInWithGoogle: (returnTo) => {
      if (!firebaseConfigured) throw new Error(configurationMessage);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      // Keep the app open so session restoration does not depend on cross-site storage.
      return googleLogin(
        () => signInWithPopup(auth, provider),
        googleRedirectSupported(auth.config.authDomain, window.location, isEmbeddedFrame())
          ? () => signInWithRedirect(auth, provider)
          : null,
        returnTo
      );
    },
    logout: () => auth ? signOut(auth) : Promise.resolve()
  }), [user, loading, redirectError]);

  return <AuthContext.Provider key={user?.uid ?? 'guest'} value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
