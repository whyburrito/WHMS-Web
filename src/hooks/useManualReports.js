import { useState, useEffect } from 'react';
import {
  collection,
  query,
  where,
  limit,
  onSnapshot,
} from 'firebase/firestore';
import { db } from '../firebaseConfig.js';

/**
 * Custom Firestore listener hook for real-time Manual Community Reports (PB05 & PB07)
 * Listens to the `manual_reports` collection written by `whms_mobile`.
 *
 * @param {Object} [options={}]
 * @param {string} [options.collectionName='manual_reports'] - Target Firestore collection
 * @param {string} [options.floorPlanId] - Optional floor plan identifier filter
 * @param {number} [options.maxReports=500] - Maximum manual reports to listen to
 * @returns {{
 *   manualReports: Array<Object>,
 *   loading: boolean,
 *   error: Error | null,
 *   count: number
 * }}
 */
export function useManualReports(options = {}) {
  const {
    collectionName = 'manual_reports',
    floorPlanId = null,
    maxReports = 500,
  } = options;

  const [state, setState] = useState({
    manualReports: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    let unsubscribe = () => {};

    try {
      const colRef = collection(db, collectionName);
      const queryConstraints = [];

      if (floorPlanId) {
        queryConstraints.push(where('floorPlanId', '==', floorPlanId));
      }

      if (maxReports) {
        queryConstraints.push(limit(maxReports));
      }

      const q =
        queryConstraints.length > 0
          ? query(colRef, ...queryConstraints)
          : query(colRef);

      unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const reports = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            reports.push({
              id: docSnap.id,
              ...data,
              signalQuality: data.signalQuality || data.signal_quality || 'moderate',
            });
          });

          setState({
            manualReports: reports,
            loading: false,
            error: null,
          });
        },
        (err) => {
          console.warn('Firestore manual_reports listener warning:', err);
          setState((prev) => ({
            ...prev,
            loading: false,
            error: err,
          }));
        }
      );
    } catch (err) {
      console.warn('Failed to initialize manual_reports Firestore query:', err);
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err,
      }));
    }

    return () => {
      unsubscribe();
    };
  }, [collectionName, floorPlanId, maxReports]);

  return {
    manualReports: state.manualReports,
    loading: state.loading,
    error: state.error,
    count: state.manualReports.length,
  };
}

export default useManualReports;
