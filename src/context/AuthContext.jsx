import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  updateProfile
} from 'firebase/auth';
import { auth, firebaseConfigured } from '../firebase';
import { isEmbeddedFrame, getAuthErrorMessage, storeAuthReturnTo } from '../utils/auth';

const AuthContext = createContext(null);
const configurationMessage = 'Add your Firebase web app values to the VITE_FIREBASE_* settings in .env, then restart Vite.';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [redirectError, setRedirectError] = useState('');

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    getRedirectResult(auth)
      .then((credential) => {
        if (active && credential?.user) setUser(credential.user);
      })
      .catch((error) => {
        if (active) setRedirectError(getAuthErrorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    redirectError,
    clearRedirectError: () => setRedirectError(''),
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
    signInWithGoogle: (returnTo = '/drive') => {
      if (!firebaseConfigured) throw new Error(configurationMessage);
      storeAuthReturnTo(returnTo);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      if (isEmbeddedFrame()) {
        return signInWithRedirect(auth, provider);
      }

      const popup = signInWithPopup(auth, provider).then((credential) => {
        setUser(credential.user);
        return credential;
      });
      return popup.catch((error) => {
        if (
          error?.code === 'auth/popup-blocked'
          || error?.code === 'auth/operation-not-supported-in-this-environment'
        ) {
          return signInWithRedirect(auth, provider);
        }
        throw error;
      });
    },
    logout: () => auth ? signOut(auth) : Promise.resolve()
  }), [user, loading, redirectError]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
