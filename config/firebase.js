import { readFileSync } from 'node:fs';
import path from 'node:path';
import admin from 'firebase-admin';
import { config } from './env.js';

let firebaseApp;

function serviceAccountFromEnvironment() {
  if (config.firebase.serviceAccountPath) {
    const accountPath = path.resolve(config.firebase.serviceAccountPath);
    return JSON.parse(readFileSync(accountPath, 'utf8'));
  }
  if (config.firebase.serviceAccountJson) {
    return JSON.parse(config.firebase.serviceAccountJson);
  }
  if (config.firebase.projectId && config.firebase.clientEmail && config.firebase.privateKey) {
    return {
      projectId: config.firebase.projectId,
      clientEmail: config.firebase.clientEmail,
      privateKey: config.firebase.privateKey.replace(/\\n/g, '\n')
    };
  }
  return null;
}

export function initializeFirebase() {
  if (firebaseApp) return firebaseApp;
  if (admin.apps.length) {
    firebaseApp = admin.app();
    return firebaseApp;
  }

  const serviceAccount = serviceAccountFromEnvironment();
  if (!serviceAccount) {
    throw new Error(
      'Configure FIREBASE_SERVICE_ACCOUNT_PATH, FIREBASE_SERVICE_ACCOUNT_JSON, or FIREBASE_PROJECT_ID/FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY'
    );
  }
  firebaseApp = admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    projectId: serviceAccount.projectId || serviceAccount.project_id || config.firebase.projectId
  });
  return firebaseApp;
}

export function getFirebaseAuth() {
  return admin.auth(initializeFirebase());
}

export function getFirestore() {
  return admin.firestore(initializeFirebase());
}
