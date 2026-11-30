import { useMemo } from "react";

export function HeatMapFilters({
  telemetryRecords = [],
  accessPoints = [],
  filters,
  onChangeFilters,
  onResetFilters,
  filteredCount = 0,
  totalCount = 0,
  blendedReportCount = 0,
}) {
  // Extract unique SSIDs from telemetry records
  const uniqueSsids = useMemo(() => {
    const set = new Set();
    telemetryRecords.forEach((rec) => {
      if (rec.ssid && String(rec.ssid).trim() !== "") {
        set.add(String(rec.ssid).trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [telemetryRecords]);

  // Extract unique BSSIDs and pair with registered AP label when available
  const uniqueBssids = useMemo(() => {
    const apLabelMap = new Map();
    accessPoints.forEach((ap) => {
      if (ap.bssid) {
        apLabelMap.set(
          String(ap.bssid).toLowerCase(),
          ap.label || ap.room || "",
        );
      }
    });

    const bssidMap = new Map();
    telemetryRecords.forEach((rec) => {
      if (!rec.bssid) return;
      const bssid = String(rec.bssid).toLowerCase().trim();
      if (!bssid) return;
      if (!bssidMap.has(bssid)) {
        bssidMap.set(bssid, {
          bssid,
          ssid: rec.ssid || "Unknown SSID",
          label: apLabelMap.get(bssid) || null,
        });
      }
    });

    return Array.from(bssidMap.values()).sort((a, b) =>
      a.bssid.localeCompare(b.bssid),
    );
  }, [telemetryRecords, accessPoints]);

  const handleFieldChange = (field, value) => {
    onChangeFilters((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const hasActiveFilters =
    filters.ssid !== "ALL" ||
    filters.bssid !== "ALL" ||
    filters.timeWindow !== "ALL" ||
    filters.blendManualReports;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "10px",
        padding: "12px 14px",
        backgroundColor: "var(--bg-surface)",
        border: "1px solid var(--border-strong)",
        borderRadius: "6px",
        fontSize: "13px",
        color: "var(--text-primary)",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        {/* Filter Controls */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "10px",
          }}
        >
          {/* Metric Layer Toggle (Signal dBm vs Speed Mbps) */}
          <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            <label
              htmlFor="hm-metric-select"
              style={{ fontSize: "11px", fontWeight: "700", color: "var(--text-muted)" }}
            >
              HEAT LAYER METRIC
            </label>
            <select
              id="hm-metric-select"
              value={filters.metricMode}
              onChange={(e) => handleFieldChange("metricMode", e.target.value)}
              style={{
                padding: "6px 10px",
                borderRadius: "4px",
                border: "1px solid var(--border-strong)",
                backgroundColor: "var(--input-bg)",
                fontSize: "13px",
                fontWeight: "600",
                color: "var(--input-text)",
              }}
            >
              <option value="rssi">Signal Strength (dBm)</option>
              <option value="speed">Internet Speed (Mbps)</option>
            </select>
          </div>

          {/* SSID Filter */}
          <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            <label
              htmlFor="hm-ssid-select"
              style={{ fontSize: "11px", fontWeight: "700", color: "var(--text-muted)" }}
            >
              SSID NETWORK
            </label>
            <select
              id="hm-ssid-select"
              value={filters.ssid}
              onChange={(e) => handleFieldChange("ssid", e.target.value)}
              style={{
                padding: "6px 10px",
                borderRadius: "4px",
                border: "1px solid var(--border-strong)",
                backgroundColor: "var(--input-bg)",
                color: "var(--input-text)",
                fontSize: "13px",
                minWidth: "150px",
              }}
            >
              <option value="ALL">All SSIDs ({uniqueSsids.length})</option>
              {uniqueSsids.map((ssid) => (
                <option key={ssid} value={ssid}>
                  {ssid}
                </option>
              ))}
            </select>
          </div>

          {/* BSSID / Access Point Filter */}
          <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            <label
              htmlFor="hm-bssid-select"
              style={{ fontSize: "11px", fontWeight: "700", color: "var(--text-muted)" }}
            >
              ACCESS POINT (BSSID)
            </label>
            <select
              id="hm-bssid-select"
              value={filters.bssid}
              onChange={(e) => handleFieldChange("bssid", e.target.value)}
              style={{
                padding: "6px 10px",
                borderRadius: "4px",
                border: "1px solid var(--border-strong)",
                backgroundColor: "var(--input-bg)",
                color: "var(--input-text)",
                fontSize: "13px",
                minWidth: "200px",
              }}
            >
              <option value="ALL">
                All Access Points ({uniqueBssids.length})
              </option>
              {uniqueBssids.map((ap) => (
                <option key={ap.bssid} value={ap.bssid}>
                  {ap.label
                    ? `${ap.label} (${ap.bssid})`
                    : `${ap.bssid} • ${ap.ssid}`}
                </option>
              ))}
            </select>
          </div>

          {/* Time Window Filter */}
          <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            <label
              htmlFor="hm-time-select"
              style={{ fontSize: "11px", fontWeight: "700", color: "var(--text-muted)" }}
            >
              TIME WINDOW
            </label>
            <select
              id="hm-time-select"
              value={filters.timeWindow}
              onChange={(e) => handleFieldChange("timeWindow", e.target.value)}
              style={{
                padding: "6px 10px",
                borderRadius: "4px",
                border: "1px solid var(--border-strong)",
                backgroundColor: "var(--input-bg)",
                color: "var(--input-text)",
                fontSize: "13px",
              }}
            >
              <option value="ALL">All Time</option>
              <option value="TODAY">Today (Last 24h)</option>
              <option value="7D">Last 7 Days</option>
            </select>
          </div>
        </div>

        {/* Manual Community Report Blending Toggle + Reset */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "7px 12px",
              backgroundColor: filters.blendManualReports
                ? "var(--accent-soft-bg)"
                : "var(--bg-inset)",
              border: filters.blendManualReports
                ? "1px solid var(--accent-soft-border)"
                : "1px solid var(--border-strong)",
              borderRadius: "6px",
              cursor: "pointer",
              fontWeight: "600",
              fontSize: "12px",
              color: filters.blendManualReports ? "var(--accent-soft-text)" : "var(--text-secondary)",
              userSelect: "none",
            }}
          >
            <input
              type="checkbox"
              checked={filters.blendManualReports}
              onChange={(e) =>
                handleFieldChange("blendManualReports", e.target.checked)
              }
              style={{
                accentColor: "#2563eb",
                width: "15px",
                height: "15px",
                cursor: "pointer",
              }}
            />
            <span>Blend Community Reports ({blendedReportCount})</span>
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              style={{
                padding: "7px 12px",
                fontSize: "12px",
                fontWeight: "600",
                backgroundColor: "var(--bg-subtle)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-strong)",
                borderRadius: "6px",
                cursor: "pointer",
              }}
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Active Filter Status Summary */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "12px",
          color: "var(--text-muted)",
          borderTop: "1px solid var(--border-color)",
          paddingTop: "6px",
        }}
      >
        <span>
          Showing <strong>{filteredCount}</strong> of{" "}
          <strong>{totalCount}</strong> telemetry scans
          {filters.blendManualReports
            ? ` + ${blendedReportCount} blended manual report(s)`
            : ""}
        </span>
        {filters.bssid !== "ALL" && (
          <span style={{ color: "#0369a1", fontWeight: "600" }}>
            Isolating AP footprint: <code>{filters.bssid}</code>
          </span>
        )}
      </div>
    </div>
  );
}

export default HeatMapFilters;