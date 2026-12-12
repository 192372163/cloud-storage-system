import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile
} from 'firebase/auth';
import { auth, firebaseConfigured } from '../firebase';

const AuthContext = createContext(null);
const configurationMessage = 'Add your Firebase web app values to the VITE_FIREBASE_* settings in .env, then restart Vite.';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return undefined;
    }
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);
    });
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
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
    signInWithGoogle: () => {
      if (!firebaseConfigured) throw new Error(configurationMessage);
      return signInWithPopup(auth, new GoogleAuthProvider());
    },
    logout: () => auth ? signOut(auth) : Promise.resolve()
  }), [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
