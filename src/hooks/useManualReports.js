import { useState, useEffect } from "react";
import {
  collection,
  query,
  where,
  limit,
  onSnapshot,
} from "firebase/firestore";

import { db } from "../firebaseConfig.js";

export function useManualReports(options = {}) {
  const {
    collectionName = "manual_reports",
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

    setState((prev) => ({
      ...prev,
      loading: true,
      error: null,
    }));

    try {
      const colRef = collection(db, collectionName);
      const constraints = []; // Only retrieve reports belonging to the selected floor.

      if (floorPlanId) {
        constraints.push(where("floorPlanId", "==", floorPlanId));
      }

      if (Number.isFinite(maxReports) && maxReports > 0) {
        constraints.push(limit(Math.floor(maxReports)));
      }

      const q = query(colRef, ...constraints);

      unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const reports = [];

          snapshot.forEach((docSnap) => {
            const data = docSnap.data();

            reports.push({
              ...data,
              id: docSnap.id,
              signalQuality:
                data.signalQuality || data.signal_quality || "moderate",
            });
          });

          setState({
            manualReports: reports,
            loading: false,
            error: null,
          });
        },
        (error) => {
          console.error("Firestore manual reports listener error:", error);

          setState((prev) => ({
            ...prev,
            loading: false,
            error,
          }));
        },
      );
    } catch (error) {
      console.error("Failed to initialize manual reports query:", error);

      setState((prev) => ({
        ...prev,
        loading: false,
        error,
      }));
    }

    return () => unsubscribe();
  }, [collectionName, floorPlanId, maxReports]);

  return {
    manualReports: state.manualReports,
    loading: state.loading,
    error: state.error,
    count: state.manualReports.length,
  };
}

export default useManualReports;
