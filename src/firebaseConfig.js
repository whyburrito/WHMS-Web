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
  apiKey: env.VITE_FIREBASE_API_KEY || "AIzaSyCsgqrmN5QlQM6gRhzFXAFuE55Ep954QUw",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "campuswifiheatmap.firebaseapp.com",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "campuswifiheatmap",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || "campuswifiheatmap.firebasestorage.app",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || "227701818680",
  appId: env.VITE_FIREBASE_APP_ID || "1:227701818680:web:19019c0fba2e1cda7d6dcd",
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || "G-E6H7EGTEQ2",
};

// Initialize Firebase singleton
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Authentication and Cloud Firestore
export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;
