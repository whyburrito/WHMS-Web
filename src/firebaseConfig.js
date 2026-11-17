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
  apiKey: "AIzaSyCsgqrmN5QlQM6gRhzFXAFuE55Ep954QUw",
  authDomain: "campuswifiheatmap.firebaseapp.com",
  projectId: "campuswifiheatmap",
  storageBucket: "campuswifiheatmap.firebasestorage.app",
  messagingSenderId: "227701818680",
  appId: "1:227701818680:web:19019c0fba2e1cda7d6dcd",
  measurementId: "G-E6H7EGTEQ2"
};

// Initialize Firebase singleton
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Authentication and Cloud Firestore
export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;
