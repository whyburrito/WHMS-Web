import { useEffect, useState } from 'react';
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebaseConfig';
import { AuthContext } from './AuthContext';

/**
 * Authentication Provider for WHMS-Web
 * Handles Firebase Authentication state, admin credential login, and RBAC validation.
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
        const role = data.role || 'user';
        setUserRole(role);
        setIsAdmin(role === 'admin');
      } else {
        // Default role if no specific profile document exists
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
   * Admin Login using email and password
   * @param {string} email
   * @param {string} password
   * @returns {Promise<import('firebase/auth').UserCredential>}
   */
  const login = async (email, password) => {
    setError(null);
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      await resolveUserRole(userCredential.user);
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
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
}

export default AuthProvider;
