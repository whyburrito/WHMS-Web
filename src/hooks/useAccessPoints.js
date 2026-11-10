import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebaseConfig.js';

const ACCESS_POINTS_COLLECTION = 'access_points';

function normalizeBssid(bssid) {
  return typeof bssid === 'string' ? bssid.trim().toLowerCase() : '';
}

export function useAccessPoints(collectionName = ACCESS_POINTS_COLLECTION) {
  const [state, setState] = useState({ accessPoints: [], loading: true, error: null });

  useEffect(() => {
    let unsubscribe = () => {};
    try {
      unsubscribe = onSnapshot(
        collection(db, collectionName),
        (snapshot) => {
          const accessPoints = snapshot.docs
            .map((snapshotDoc) => ({ id: snapshotDoc.id, ...snapshotDoc.data() }))
            .sort((a, b) => (a.label || a.bssid || '').localeCompare(b.label || b.bssid || ''));
          setState({ accessPoints, loading: false, error: null });
        },
        (error) => {
          console.error('Firestore access point listener error:', error);
          setState((previous) => ({ ...previous, loading: false, error }));
        }
      );
    } catch (error) {
      console.error('Failed to initialize access point Firestore listener:', error);
      setState((previous) => ({ ...previous, loading: false, error }));
    }
    return () => unsubscribe();
  }, [collectionName]);

  const saveAccessPoint = async (accessPoint) => {
    const bssid = normalizeBssid(accessPoint?.bssid);
    if (!bssid) throw new Error('A valid BSSID is required to save an access point.');
    const data = { ...accessPoint };
    delete data.id;
    await setDoc(doc(db, collectionName, bssid), {
      ...data,
      bssid,
      label: typeof data.label === 'string' ? data.label.trim() : '',
      updatedAt: new Date().toISOString(),
    }, { merge: true });
  };

  const deleteAccessPoint = async (bssid) => {
    const normalizedBssid = normalizeBssid(bssid);
    if (!normalizedBssid) throw new Error('A valid BSSID is required to delete an access point.');
    await deleteDoc(doc(db, collectionName, normalizedBssid));
  };

  return {
    accessPoints: state.accessPoints,
    loading: state.loading,
    error: state.error,
    addAccessPoint: saveAccessPoint,
    updateAccessPoint: saveAccessPoint,
    deleteAccessPoint,
  };
}

export default useAccessPoints;