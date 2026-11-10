import { useEffect, useState } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebaseConfig';
import { AuthContext } from './AuthContext';

/**
 * Authentication Provider for WHMS-Web (PB01 & PB02)
 * Handles Firebase Authentication state, user registration, credential login,
 * automatic Firestore user profile provisioning, and RBAC validation.
 */
export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  /**
   * Determine whether a user holds administrator privileges:
   * 1. Checks Firebase Auth custom claims (tokenResult.claims.admin or claims.role === 'admin')
   * 2. Checks Cloud Firestore 'users/{uid}' document (doc.role === 'admin')
   */
  const resolveUserRole = async (user) => {
    if (!user) {
      setUserRole(null);
      setIsAdmin(false);
      return;
    }

    try {
      // 1. Check custom claims first
      const tokenResult = await user.getIdTokenResult();
      if (tokenResult.claims.admin === true || tokenResult.claims.role === 'admin') {
        setUserRole('admin');
        setIsAdmin(true);
        return;
      }

      // 2. Query Firestore RBAC document under 'users' collection
      const userDocRef = doc(db, 'users', user.uid);
      const userDocSnap = await getDoc(userDocRef);

      if (userDocSnap.exists()) {
        const data = userDocSnap.data();
        const role = data.role === 'admin' ? 'admin' : 'user';
        setUserRole(role);
        setIsAdmin(role === 'admin');
      } else {
        // Provision default user profile in Firestore if none exists yet
        try {
          await setDoc(
            userDocRef,
            {
              email: user.email || '',
              role: 'user',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch {
          // Ignore write errors if offline or rules restrict unconfigured demo project
        }
        setUserRole('user');
        setIsAdmin(false);
      }
    } catch (err) {
      console.warn('Failed to verify user role from Firestore:', err);
      // Fallback: Default to standard user upon error
      setUserRole('user');
      setIsAdmin(false);
    }
  };

  /**
   * Sign in with email and password (supports both Standard Users & Administrators)
   * @param {string} email
   * @param {string} password
   * @returns {Promise<import('firebase/auth').UserCredential>}
   */
  const login = async (email, password) => {
    setError(null);
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);
      await resolveUserRole(userCredential.user);
      return userCredential;
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  /**
   * Register a new user account and create their Firestore RBAC document
   * @param {string} email
   * @param {string} password
   * @returns {Promise<import('firebase/auth').UserCredential>}
   */
  const register = async (email, password) => {
    setError(null);
    try {
      const cleanEmail = email.trim();
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      const user = userCredential.user;

      try {
        const userDocRef = doc(db, 'users', user.uid);
        await setDoc(
          userDocRef,
          {
            email: cleanEmail,
            role: 'user',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (profileErr) {
        console.warn('Could not write initial user profile to Firestore:', profileErr);
      }

      await resolveUserRole(user);
      return userCredential;
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  /**
   * Sign out current user
   */
  const logout = async () => {
    setError(null);
    try {
      await signOut(auth);
      setCurrentUser(null);
      setUserRole(null);
      setIsAdmin(false);
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        await resolveUserRole(user);
      } else {
        setUserRole(null);
        setIsAdmin(false);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const value = {
    currentUser,
    userRole,
    isAdmin,
    loading,
    error,
    login,
    register,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
}

export default AuthProvider;
