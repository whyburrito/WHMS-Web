import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { auth, db } from "../firebaseConfig";
import { useAuth } from "../context/useAuth";
import HeatMapDashboard from "./HeatMapDashboard";
import {
  getFloorPlans,
  uploadFloorPlan,
  deleteFloorPlan,
  getFloorPlanImageUrl,
} from "../services/floorPlanApi";
import { BUILT_IN_FLOORS, getRoomsForFloorPlan } from "../data/campusRooms";

const DEFAULT_BUILT_IN_PLAN =
  BUILT_IN_FLOORS.find((f) => f.id === "campus-building-fl6") ||
  BUILT_IN_FLOORS[0];

export default function FloorPlanManager({
  points = null,
  telemetryRecords = null,
  manualReports = null,
  accessPoints = [],
  floorPlanBounds = [
    [0, 0],
    [800, 1000],
  ],
  floorPlanId = DEFAULT_BUILT_IN_PLAN.id,
  height = "620px",
  width = "100%",
}) {
  const { currentUser, isAdmin: authIsAdmin } = useAuth();
  const [uploadedPlans, setUploadedPlans] = useState([]);
  const [selectedId, setSelectedId] = useState(floorPlanId || DEFAULT_BUILT_IN_PLAN.id);
  const [hasAdminClaim, setHasAdminClaim] = useState(false);

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [name, setName] = useState("");
  const [building, setBuilding] = useState("");
  const [floor, setFloor] = useState("");
  const [file, setFile] = useState(null);

  const isAdmin = Boolean(authIsAdmin || hasAdminClaim);

  const allFloorPlans = useMemo(() => {
    return [...BUILT_IN_FLOORS, ...uploadedPlans];
  }, [uploadedPlans]);

  const loadFloorPlans = useCallback(async () => {
    setError("");
    setLoading(true);

    try {
      if (auth.currentUser) {
        const result = await getFloorPlans();
        const plans = Array.isArray(result) ? result : [];
        setUploadedPlans(plans);
        setSelectedId((currentId) => {
          if (
            BUILT_IN_FLOORS.some((plan) => plan.id === currentId) ||
            plans.some((plan) => plan.id === currentId)
          ) {
            return currentId;
          }
          return plans[0]?.id || DEFAULT_BUILT_IN_PLAN.id;
        });
        return;
      }
    } catch {
      // Fall back to direct Firestore query if local Express API is offline
      try {
        const snapshot = await getDocs(
          query(collection(db, "floorPlans"), orderBy("createdAt", "desc"))
        );
        const firestorePlans = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));
        setUploadedPlans(firestorePlans);
      } catch {
        // Keep built-in default floor plan active without blocking the dashboard
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const user = auth.currentUser;

        if (user) {
          const tokenResult = await user.getIdTokenResult();
          if (active) {
            setHasAdminClaim(tokenResult.claims.admin === true);
          }
        } else if (active) {
          setHasAdminClaim(false);
        }

        if (active) {
          await loadFloorPlans();
        }
      } catch {
        if (active) {
          setLoading(false);
        }
      }
    }

    initialize();

    return () => {
      active = false;
    };
  }, [currentUser, loadFloorPlans]);

  const selectedFloorPlan =
    allFloorPlans.find((plan) => plan.id === selectedId) ||
    DEFAULT_BUILT_IN_PLAN;

  const activeFloorPlanId =
    selectedFloorPlan.floorPlanId || selectedFloorPlan.id || floorPlanId;

  const activeRooms = useMemo(
    () => getRoomsForFloorPlan(activeFloorPlanId),
    [activeFloorPlanId]
  );

  const filteredExternalTelemetry = useMemo(() => {
    if (telemetryRecords === null) return null;
    return telemetryRecords.filter(
      (rec) => !rec.floorPlanId || rec.floorPlanId === activeFloorPlanId
    );
  }, [telemetryRecords, activeFloorPlanId]);

  const filteredExternalReports = useMemo(() => {
    if (manualReports === null) return null;
    return manualReports.filter(
      (rep) => !rep.floorPlanId || rep.floorPlanId === activeFloorPlanId
    );
  }, [manualReports, activeFloorPlanId]);

  async function handleUpload(event) {
    event.preventDefault();

    if (!file) {
      setError("Please select a floor-plan image.");
      return;
    }

    setUploading(true);
    setError("");
    setMessage("");

    try {
      const formData = new FormData();

      formData.append("name", name);
      formData.append("building", building);
      formData.append("floor", floor);
      formData.append("floorPlan", file);

      const result = await uploadFloorPlan(formData);

      await loadFloorPlans();

      if (result.id) {
        setSelectedId(result.id);
      }

      setName("");
      setBuilding("");
      setFloor("");
      setFile(null);

      event.target.reset();

      setMessage("Floor plan uploaded successfully.");
    } catch (err) {
      setError(err.message || "Floor-plan upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete() {
    if (!selectedFloorPlan || selectedFloorPlan.isBuiltIn) return;

    const confirmed = window.confirm(
      `Delete "${selectedFloorPlan.name}"? This also deletes its image file.`
    );

    if (!confirmed) return;

    setError("");
    setMessage("");

    try {
      await deleteFloorPlan(selectedFloorPlan.id);
      setMessage("Floor plan deleted successfully.");
      setSelectedId(DEFAULT_BUILT_IN_PLAN.id);
      await loadFloorPlans();
    } catch (err) {
      setError(err.message || "Unable to delete floor plan.");
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section
        style={{
          padding: 16,
          backgroundColor: "#ffffff",
          border: "1px solid #cbd5e1",
          borderRadius: 8,
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          alignItems: "center",
        }}
      >
        <label style={{ fontSize: "13px", color: "#0f172a" }}>
          <strong>Available Floor Plans:</strong>{" "}
          <select
            value={selectedFloorPlan.id}
            onChange={(event) => setSelectedId(event.target.value)}
            style={{
              padding: "6px 10px",
              borderRadius: "4px",
              border: "1px solid #cbd5e1",
              fontSize: "13px",
              marginLeft: "6px",
            }}
          >
            {allFloorPlans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.label
                  ? `${plan.label} (${plan.building})`
                  : `${plan.name} — ${plan.building}, ${plan.floor}`}
              </option>
            ))}
          </select>
        </label>

        {isAdmin && selectedFloorPlan && !selectedFloorPlan.isBuiltIn && (
          <button
            type="button"
            onClick={handleDelete}
            style={{
              padding: "6px 12px",
              backgroundColor: "#dc2626",
              color: "#ffffff",
              border: "none",
              borderRadius: "4px",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Delete Selected Floor Plan
          </button>
        )}

        <button
          type="button"
          onClick={loadFloorPlans}
          disabled={loading}
          style={{
            padding: "6px 12px",
            backgroundColor: "#f1f5f9",
            color: "#334155",
            border: "1px solid #cbd5e1",
            borderRadius: "4px",
            fontSize: "12px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </section>

      {isAdmin && (
        <form
          onSubmit={handleUpload}
          style={{
            padding: 16,
            backgroundColor: "#ffffff",
            border: "1px solid #cbd5e1",
            borderRadius: 8,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <h3 style={{ margin: 0, fontSize: "16px", color: "#0f172a" }}>
            Upload Custom Floor Plan
          </h3>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "10px",
            }}
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Floor-plan name"
              required
              style={{
                padding: "7px 10px",
                borderRadius: "4px",
                border: "1px solid #cbd5e1",
                fontSize: "13px",
              }}
            />

            <input
              value={building}
              onChange={(e) => setBuilding(e.target.value)}
              placeholder="Building name"
              required
              style={{
                padding: "7px 10px",
                borderRadius: "4px",
                border: "1px solid #cbd5e1",
                fontSize: "13px",
              }}
            />

            <input
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
              placeholder="Floor designation"
              required
              style={{
                padding: "7px 10px",
                borderRadius: "4px",
                border: "1px solid #cbd5e1",
                fontSize: "13px",
              }}
            />

            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              required
              style={{ fontSize: "13px", alignSelf: "center" }}
            />
          </div>

          <div>
            <button
              type="submit"
              disabled={uploading}
              style={{
                padding: "8px 16px",
                backgroundColor: "#0f172a",
                color: "#ffffff",
                border: "none",
                borderRadius: "4px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: uploading ? "not-allowed" : "pointer",
              }}
            >
              {uploading ? "Uploading..." : "Upload Floor Plan"}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" style={{ color: "#b91c1c", fontSize: "13px" }}>
          {error}
        </p>
      )}

      {message && (
        <p role="status" style={{ color: "#15803d", fontSize: "13px" }}>
          {message}
        </p>
      )}

      <HeatMapDashboard
        key={selectedFloorPlan.id}
        floorPlanUrl={getFloorPlanImageUrl(selectedFloorPlan.fileUrl)}
        floorPlanBounds={floorPlanBounds}
        floorPlanId={activeFloorPlanId}
        points={filteredExternalTelemetry === null ? points : null}
        telemetryRecords={filteredExternalTelemetry}
        manualReports={filteredExternalReports}
        accessPoints={accessPoints}
        rooms={activeRooms}
        isAdmin={isAdmin}
        height={height}
        width={width}
      />
    </div>
  );
}
