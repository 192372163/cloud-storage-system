export function isEmbeddedFrame(windowObject = window) {
  try {
    return windowObject.top !== windowObject.self;
  } catch {
    return true;
  }
}

export function getAuthErrorMessage(error) {
  switch (error?.code) {
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled.';
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled. Please try once more.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Google sign-in is not supported in this browser view. Opening redirect sign-in instead.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google sign-in in Firebase. Add the deployed Vercel domain to Firebase Authorized domains.';
    case 'auth/invalid-api-key':
      return 'Firebase is not configured correctly. Check the VITE_FIREBASE_* environment variables.';
    case 'auth/network-request-failed':
      return 'Network error during sign-in. Check your connection and try again.';
    case 'auth/too-many-requests':
      return 'Too many sign-in attempts. Wait a moment and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using another sign-in method.';
    default:
      return error?.message || 'Something went wrong. Please try again.';
  }
}

export function storeAuthReturnTo(path) {
  if (typeof path === 'string' && path.startsWith('/') && !path.startsWith('//')) {
    sessionStorage.setItem('cloudspace-auth-return-to', path);
  }
}

export function getStoredAuthReturnTo(fallback = '/drive') {
  const stored = sessionStorage.getItem('cloudspace-auth-return-to');
  return typeof stored === 'string' && stored.startsWith('/') && !stored.startsWith('//')
    ? stored
    : fallback;
}

export function clearAuthReturnTo() {
  sessionStorage.removeItem('cloudspace-auth-return-to');
}
