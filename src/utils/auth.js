const pendingGoogle = 'cloudspace-google-pending';

// Cross-site Firebase redirects can lose their state when browser storage is partitioned.
export function googleRedirectSupported(authDomain, location, embedded) {
  return !embedded && location.protocol === 'https:' && Boolean(authDomain) &&
    authDomain.trim().toLowerCase() === location.host.toLowerCase();
}

export async function googleLogin(popup, redirect, returnTo) {
  try {
    return await popup();
  } catch (error) {
    if (!redirect || !['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(error?.code)) throw error;
  }
  try {
    sessionStorage.setItem(pendingGoogle, '1');
  } catch {
    throw new Error('Open CloudSpace in Chrome or Edge and enable site storage to sign in.');
  }
  storeAuthReturnTo(returnTo);
  try {
    return await redirect();
  } catch (error) {
    consumeGoogleAttempt();
    clearAuthReturnTo();
    throw error;
  }
}

export function consumeGoogleAttempt() {
  try {
    const pending = sessionStorage.getItem(pendingGoogle);
    sessionStorage.removeItem(pendingGoogle);
    return pending === '1';
  } catch {
    return false;
  }
}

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
      return 'Allow pop-ups for this site in your browser settings, then select Continue with Google again. If you opened a link inside another app, open it in your browser first.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled.';
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled. Please try once more.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Open this page in a full browser window to sign in with Google.';
    case 'auth/web-storage-unsupported':
      return 'Enable site storage in your browser and try signing in again.';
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

const returnKey = 'cloudspace-auth-return-to';

function isLocalPath(path) {
  return typeof path === 'string' && path.startsWith('/') &&
    !path.startsWith('//') && !/[\\\x00-\x1f]/.test(path);
}

export function storeAuthReturnTo(path) {
  if (!isLocalPath(path)) return clearAuthReturnTo();
  try {
    sessionStorage.setItem(returnKey, path);
  } catch {
    // Storage can be disabled in private or embedded browsers.
    clearAuthReturnTo();
  }
}

export function getStoredAuthReturnTo(fallback = '/drive') {
  try {
    const stored = sessionStorage.getItem(returnKey);
    return isLocalPath(stored) ? stored : fallback;
  } catch {
    return fallback;
  }
}

export function clearAuthReturnTo() {
  try {
    sessionStorage.removeItem(returnKey);
  } catch {
    // Unavailable storage should never block navigation.
  }
}
