import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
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

const MAX_FIRESTORE_DATA_URL_BYTES = 750 * 1024;

function formatFloorPlanTitle(plan) {
  const rawBuilding = (plan.building || "Interweave")
    .replace(/^CIIT\s+/i, "")
    .trim();
  const buildingName = /^main campus$/i.test(rawBuilding)
    ? "Interweave"
    : rawBuilding || "Interweave";
  const floorName = (plan.floor || plan.floorLabel || plan.name || "")
    .replace(/\s*&\s*Grounds$/i, "")
    .trim();
  if (buildingName && floorName) {
    return `CIIT ${buildingName} - ${floorName}`;
  }
  return plan.name || plan.label || "Untitled Floor Plan";
}

function readFileAsDataUrl(selectedFile) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(selectedFile);
  });
}

function getCreatedAtMs(plan) {
  if (!plan?.createdAt) return 0;
  if (typeof plan.createdAt?.seconds === "number") {
    return plan.createdAt.seconds * 1000;
  }
  const parsed = Date.parse(plan.createdAt);
  return Number.isNaN(parsed) ? 0 : parsed;
}

const lightControlStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: "7px 10px",
  borderRadius: "4px",
  border: "1px solid var(--border-strong)",
  fontSize: "13px",
  backgroundColor: "var(--input-bg)",
  color: "var(--input-text)",
};

function LabeledField({ label, children }) {
  return (
    <label
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "4px",
        textAlign: "left",
      }}
    >
      <span
        style={{
          fontSize: "11px",
          fontWeight: 700,
          color: "var(--text-muted)",
          letterSpacing: "0.02em",
        }}
      >
        {label}
      </span>
      {children}
    </label>
  );
}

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
  const [selectedId, setSelectedId] = useState(
    floorPlanId || DEFAULT_BUILT_IN_PLAN.id
  );
  const [hasAdminClaim, setHasAdminClaim] = useState(false);

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Upload form state
  const [name, setName] = useState("");
  const [building, setBuilding] = useState("Interweave");
  const [floor, setFloor] = useState("");
  const [file, setFile] = useState(null);

  // Edit selected floor plan state
  const [editingPlan, setEditingPlan] = useState(null);

  const isAdmin = Boolean(authIsAdmin || hasAdminClaim);

  const allFloorPlans = useMemo(() => {
    const builtInIds = new Set(BUILT_IN_FLOORS.map((f) => f.id));
    const firestoreById = new Map(uploadedPlans.map((p) => [p.id, p]));
    const consumedUploadIds = new Set();

    const mergedBuiltIn = BUILT_IN_FLOORS.map((builtIn) => {
      let override = firestoreById.get(builtIn.id);
      if (!override && builtIn.id === "campus-building-fl8") {
        override = uploadedPlans.find((p) =>
          /8th|bleachers/i.test(`${p.floor || ""} ${p.name || ""}`)
        );
      }
      if (!override) return builtIn;
      consumedUploadIds.add(override.id);
      return {
        ...builtIn,
        ...override,
        id: builtIn.id,
        floorPlanId: builtIn.floorPlanId,
        fileUrl: override.fileUrl || builtIn.fileUrl,
        isBuiltIn: true,
      };
    });

    const customOnlyPlans = uploadedPlans.filter(
      (plan) =>
        !builtInIds.has(plan.id) &&
        !builtInIds.has(plan.floorPlanId) &&
        !consumedUploadIds.has(plan.id)
    );

    return [...mergedBuiltIn, ...customOnlyPlans];
  }, [uploadedPlans]);

  const loadFloorPlans = useCallback(async () => {
    setError("");
    setLoading(true);

    try {
      if (auth.currentUser) {
        try {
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
        } catch {
          // Local Express API offline; query Cloud Firestore directly below
        }
      }

      const snapshot = await getDocs(collection(db, "floorPlans"));
      const firestorePlans = snapshot.docs
        .map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }))
        .sort((a, b) => getCreatedAtMs(b) - getCreatedAtMs(a));

      // Automatically link any custom-uploaded 8th Floor/Bleachers SVG to canonical campus-building-fl8
      const hasCanonicalFl8 = firestorePlans.some(
        (p) => p.id === "campus-building-fl8" && p.fileUrl
      );
      const customFl8 = firestorePlans.find(
        (p) =>
          p.id !== "campus-building-fl8" &&
          /8th|bleachers/i.test(`${p.floor || ""} ${p.name || ""}`) &&
          p.fileUrl
      );
      if (customFl8 && !hasCanonicalFl8 && auth.currentUser) {
        try {
          await setDoc(
            doc(db, "floorPlans", "campus-building-fl8"),
            {
              floorPlanId: "campus-building-fl8",
              name: "CIIT Interweave - 8th Floor/Bleachers",
              building: customFl8.building || "Interweave",
              floor: "8th Floor/Bleachers",
              fileUrl: customFl8.fileUrl,
              customZones: getRoomsForFloorPlan("campus-building-fl8"),
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
          await deleteDoc(doc(db, "floorPlans", customFl8.id));
        } catch {
          // Ignore if non-admin or offline
        }
      }

      setUploadedPlans(firestorePlans);
    } catch {
      // Keep built-in default floor plans active without blocking the dashboard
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
    allFloorPlans.find((plan) => plan.id === DEFAULT_BUILT_IN_PLAN.id) ||
    allFloorPlans[0];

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
      let uploadedId = null;

      try {
        const formData = new FormData();
        formData.append("name", name.trim());
        formData.append("building", building.trim());
        formData.append("floor", floor.trim());
        formData.append("floorPlan", file);

        const result = await uploadFloorPlan(formData);
        uploadedId = result?.id || null;
      } catch {
        // Fallback: save lightweight SVG / image directly to Cloud Firestore when Express API isn't running
        if (file.size > MAX_FIRESTORE_DATA_URL_BYTES) {
          throw new Error(
            "Image exceeds the 750 KB limit. Please export as a lightweight SVG (< 750 KB) or compressed image."
          );
        }
        const dataUrl = await readFileAsDataUrl(file);
        const docRef = await addDoc(collection(db, "floorPlans"), {
          name: name.trim(),
          building: building.trim(),
          floor: floor.trim(),
          fileUrl: dataUrl,
          mimeType: file.type || "image/svg+xml",
          fileSize: file.size,
          createdBy: auth.currentUser?.uid || null,
          createdAt: serverTimestamp(),
          updatedAt: new Date().toISOString(),
        });
        uploadedId = docRef.id;
      }

      await loadFloorPlans();

      if (uploadedId) {
        setSelectedId(uploadedId);
      }

      setName("");
      setBuilding("Interweave");
      setFloor("");
      setFile(null);

      event.target.reset();

      setMessage("Floor plan uploaded and saved successfully.");
    } catch (err) {
      setError(err.message || "Floor-plan upload failed.");
    } finally {
      setUploading(false);
    }
  }

  function openEditModal() {
    if (!selectedFloorPlan) return;
    setError("");
    setMessage("");
    setEditingPlan({
      id: selectedFloorPlan.id,
      name: selectedFloorPlan.name || formatFloorPlanTitle(selectedFloorPlan),
      building: selectedFloorPlan.building || "Interweave",
      floor: selectedFloorPlan.floor || selectedFloorPlan.floorLabel || "",
      fileUrl: selectedFloorPlan.fileUrl || "",
      replacementFile: null,
    });
  }

  async function handleSaveEdit(event) {
    event.preventDefault();
    if (!editingPlan) return;

    setSavingEdit(true);
    setError("");
    setMessage("");

    try {
      let nextFileUrl = editingPlan.fileUrl;

      if (editingPlan.replacementFile) {
        if (editingPlan.replacementFile.size > MAX_FIRESTORE_DATA_URL_BYTES) {
          throw new Error(
            "Replacement file exceeds the 750 KB limit. Please use a compressed image or lightweight SVG."
          );
        }
        nextFileUrl = await readFileAsDataUrl(editingPlan.replacementFile);
      }

      await setDoc(
        doc(db, "floorPlans", editingPlan.id),
        {
          name: editingPlan.name.trim(),
          building: editingPlan.building.trim(),
          floor: editingPlan.floor.trim(),
          fileUrl: nextFileUrl,
          floorPlanId: selectedFloorPlan.floorPlanId || editingPlan.id,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      setEditingPlan(null);
      await loadFloorPlans();
      setMessage("Floor plan details saved successfully.");
    } catch (err) {
      setError(err.message || "Unable to update floor plan.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    if (!selectedFloorPlan || selectedFloorPlan.isBuiltIn) return;

    const confirmed = window.confirm(
      `Delete "${formatFloorPlanTitle(selectedFloorPlan)}"?`
    );

    if (!confirmed) return;

    setError("");
    setMessage("");

    try {
      try {
        await deleteFloorPlan(selectedFloorPlan.id);
      } catch {
        // Direct Firestore deletion when local Express API is offline
        await deleteDoc(doc(db, "floorPlans", selectedFloorPlan.id));
      }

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
          backgroundColor: "var(--bg-surface)",
          border: "1px solid var(--border-strong)",
          borderRadius: 8,
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          alignItems: "center",
        }}
      >
        <label style={{ fontSize: "13px", color: "var(--text-primary)" }}>
          <strong>Available Floor Plans:</strong>{" "}
          <select
            value={selectedFloorPlan.id}
            onChange={(event) => {
              setSelectedId(event.target.value);
              setEditingPlan(null);
            }}
            style={{
              ...lightControlStyle,
              padding: "6px 10px",
              marginLeft: "6px",
              fontWeight: 500,
            }}
          >
            {allFloorPlans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {formatFloorPlanTitle(plan)}
              </option>
            ))}
          </select>
        </label>

        {isAdmin && (
          <button
            type="button"
            onClick={openEditModal}
            style={{
              padding: "6px 12px",
              backgroundColor: editingPlan ? "#1d4ed8" : "var(--accent-soft-bg)",
              color: editingPlan ? "#ffffff" : "var(--accent-soft-text)",
              border: "1px solid var(--accent-soft-border)",
              borderRadius: "4px",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            ✎ Edit Floor Plan
          </button>
        )}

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
            backgroundColor: "var(--bg-subtle)",
            color: "var(--text-secondary)",
            border: "1px solid var(--border-strong)",
            borderRadius: "4px",
            fontSize: "12px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </section>

      {isAdmin && editingPlan && (
        <form
          onSubmit={handleSaveEdit}
          style={{
            padding: 16,
            backgroundColor: "var(--accent-soft-bg)",
            border: "1px solid var(--accent-soft-border)",
            borderRadius: 8,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            textAlign: "left",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <h3 style={{ margin: 0, fontSize: "15px", color: "var(--accent-soft-text)" }}>
              Edit Floor Plan — {formatFloorPlanTitle(selectedFloorPlan)}
            </h3>
            <button
              type="button"
              onClick={() => setEditingPlan(null)}
              style={{
                padding: "4px 10px",
                backgroundColor: "var(--bg-surface)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-strong)",
                borderRadius: "4px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: "12px",
              alignItems: "end",
            }}
          >
            <LabeledField label="BUILDING NAME">
              <input
                value={editingPlan.building}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, building: e.target.value })
                }
                placeholder="Building (e.g., Interweave)"
                required
                style={lightControlStyle}
              />
            </LabeledField>

            <LabeledField label="FLOOR DESIGNATION">
              <input
                value={editingPlan.floor}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, floor: e.target.value })
                }
                placeholder="Floor (e.g., 5th Floor)"
                required
                style={lightControlStyle}
              />
            </LabeledField>

            <LabeledField label="DISPLAY TITLE">
              <input
                value={editingPlan.name}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, name: e.target.value })
                }
                placeholder="Display title"
                required
                style={lightControlStyle}
              />
            </LabeledField>

            <LabeledField label="REPLACEMENT FILE (SVG, PNG, JPG, WEBP — OPTIONAL)">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                onChange={(e) =>
                  setEditingPlan({
                    ...editingPlan,
                    replacementFile: e.target.files?.[0] || null,
                  })
                }
                title="Optional: replace floor plan SVG or image"
                style={{
                  fontSize: "12px",
                  padding: "5px 0",
                  color: "#0f172a",
                  colorScheme: "light",
                }}
              />
            </LabeledField>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              type="submit"
              disabled={savingEdit}
              style={{
                padding: "7px 14px",
                backgroundColor: "#1d4ed8",
                color: "#ffffff",
                border: "none",
                borderRadius: "4px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: savingEdit ? "not-allowed" : "pointer",
              }}
            >
              {savingEdit ? "Saving..." : "Save Changes"}
            </button>
            <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
              Updates are synced live so your team sees them right away.
            </span>
          </div>
        </form>
      )}

      {isAdmin && (
        <form
          onSubmit={handleUpload}
          style={{
            padding: 16,
            backgroundColor: "var(--bg-surface)",
            border: "1px solid var(--border-strong)",
            borderRadius: 8,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            textAlign: "left",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "16px", color: "var(--text-primary)" }}>
            Upload Custom Floor Plan
          </h3>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "12px",
              alignItems: "end",
            }}
          >
            <LabeledField label="FLOOR PLAN LABEL">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Floor-plan label (e.g., 1st Floor Lobby)"
                required
                style={lightControlStyle}
              />
            </LabeledField>

            <LabeledField label="BUILDING NAME">
              <input
                value={building}
                onChange={(e) => setBuilding(e.target.value)}
                placeholder="Building name (e.g., Interweave)"
                required
                style={lightControlStyle}
              />
            </LabeledField>

            <LabeledField label="FLOOR DESIGNATION">
              <input
                value={floor}
                onChange={(e) => setFloor(e.target.value)}
                placeholder="Floor designation (e.g., 1st Floor)"
                required
                style={lightControlStyle}
              />
            </LabeledField>

            <LabeledField label="FLOOR PLAN FILE (SVG, PNG, JPG, WEBP)">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                required
                style={{
                  fontSize: "13px",
                  padding: "5px 0",
                  color: "#0f172a",
                  colorScheme: "light",
                }}
              />
            </LabeledField>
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
