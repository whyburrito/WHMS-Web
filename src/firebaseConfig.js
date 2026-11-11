import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

/**
 * Firebase Configuration for WHMS-Web
 * Environment variables configured via Vite (import.meta.env)
 * Fallback values are provided to ensure safe initialization during development/mocking.
 */
const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'whms-telemetry.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'whms-telemetry',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'whms-telemetry.appspot.com',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '1234567890',
  appId: env.VITE_FIREBASE_APP_ID || '1:1234567890:web:abcdef123456',
  ...(env.VITE_FIREBASE_MEASUREMENT_ID ? { measurementId: env.VITE_FIREBASE_MEASUREMENT_ID } : {}),
};

// Initialize Firebase singleton
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Authentication and Cloud Firestore
export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;
