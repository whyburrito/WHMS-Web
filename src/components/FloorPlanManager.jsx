
import { useEffect, useState } from "react";
import { auth } from "../firebaseConfig";
import HeatMapDashboard from "./HeatMapDashboard";
import {getFloorPlans, uploadFloorPlan, deleteFloorPlan, getFloorPlanImageUrl} from "../services/floorPlanApi";

export default function FloorPlanManager({
    points = null,
    telemetryRecords = null,
    manualReports = null,
    floorPlanBounds = [[0, 0], [800, 1000]],
    floorPlanId = "campus-building-fl5",
    height = "620px",
    width = "100%",
    }) {
    const [floorPlans, setFloorPlans] = useState([]);
    const [selectedId, setSelectedId] = useState("");
    const [isAdmin, setIsAdmin] = useState(false);

    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const [name, setName] = useState("");
    const [building, setBuilding] = useState("");
    const [floor, setFloor] = useState("");
    const [file, setFile] = useState(null);

    async function loadFloorPlans() {
        setError("");

        try {
        const result = await getFloorPlans();

        setFloorPlans(result);

        setSelectedId((currentId) => {
            if (result.some((plan) => plan.id === currentId)) {
            return currentId;
            }

            return result[0]?.id || "";
        });
        } catch (err) {
        setError(err.message || "Unable to load floor plans.");
        } finally {
        setLoading(false);
        }
    }

    useEffect(() => {
        let active = true;

        async function initialize() {
        try {
            const user = auth.currentUser;

            if (user) {
            const tokenResult = await user.getIdTokenResult(true);

            if (active) {
                setIsAdmin(tokenResult.claims.admin === true);
            }
            }

            if (active) {
            await loadFloorPlans();
            }
        } catch (err) {
            if (active) {
            setError(err.message || "Unable to initialize floor plans.");
            setLoading(false);
            }
        }
        }

        initialize();

        return () => {
        active = false;
        };
    }, []);

    const selectedFloorPlan = floorPlans.find(
        (plan) => plan.id === selectedId
    );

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
        if (!selectedFloorPlan) return;

        const confirmed = window.confirm(
        `Delete "${selectedFloorPlan.name}"? This also deletes its image file.`
        );

        if (!confirmed) return;

        setError("");
        setMessage("");

        try {
        await deleteFloorPlan(selectedFloorPlan.id);
        setMessage("Floor plan deleted successfully.");
        await loadFloorPlans();
        } catch (err) {
        setError(err.message || "Unable to delete floor plan.");
        }
    }

    if (loading) {
        return <p>Loading floor plans...</p>;
    }

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <section
            style={{
            padding: 16,
            border: "1px solid #cbd5e1",
            borderRadius: 8,
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            alignItems: "center",
            }}
        >
            <label>
            <strong>Available Floor Plans:</strong>{" "}
            <select
                value={selectedId}
                onChange={(event) => setSelectedId(event.target.value)}
            >
                <option value="">Select a floor plan</option>

                {floorPlans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                    {plan.name} — {plan.building}, {plan.floor}
                </option>
                ))}
            </select>
            </label>

            {isAdmin && selectedFloorPlan && (
            <button type="button" onClick={handleDelete}>
                Delete Selected Floor Plan
            </button>
            )}

            <button type="button" onClick={loadFloorPlans}>
            Refresh
            </button>
        </section>

        {isAdmin && (
            <form
            onSubmit={handleUpload}
            style={{
                padding: 16,
                border: "1px solid #cbd5e1",
                borderRadius: 8,
                display: "flex",
                flexDirection: "column",
                gap: 10,
            }}
            >
            <h3 style={{ margin: 0 }}>Upload a Floor Plan</h3>

            <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Floor-plan name"
                required
            />

            <input
                value={building}
                onChange={(e) => setBuilding(e.target.value)}
                placeholder="Building name"
                required
            />

            <input
                value={floor}
                onChange={(e) => setFloor(e.target.value)}
                placeholder="Floor designation"
                required
            />

            <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                required
            />

            <button type="submit" disabled={uploading}>
                {uploading ? "Uploading..." : "Upload Floor Plan"}
            </button>
            </form>
        )}

        {error && (
            <p role="alert" style={{ color: "#b91c1c" }}>
            {error}
            </p>
        )}

        {message && (
            <p role="status" style={{ color: "#15803d" }}>
            {message}
            </p>
        )}

        {selectedFloorPlan ? (
            <HeatMapDashboard
                key={selectedFloorPlan.id}
                floorPlanUrl={getFloorPlanImageUrl(selectedFloorPlan.fileUrl)}
                floorPlanBounds={floorPlanBounds}
                floorPlanId={floorPlanId}
                points={points}
                telemetryRecords={telemetryRecords}
                manualReports={manualReports}
                height={height}
                width={width}
            />
        ) : (
            <p>
            No uploaded floor plans found. Administrators can upload one above.
            </p>
        )}
        </div>
    );
    }