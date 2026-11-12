import { useMemo, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { AuthProvider } from './context/AuthProvider';
import { AdminLogin } from './components/AdminLogin';
import { AdminOnlyGate } from './components/AuthGuards';
import { HeatMapDashboard } from './components/HeatMapDashboard';
import { AccessPointManager } from './components/AccessPointManager';
import { normalizeRssiToIntensity } from './hooks/useTelemetryData';
import { svgYToLeafletLat } from './data/campusRooms';
import './App.css';

// Sample telemetry records matching exact whms_mobile schema & 5th Floor SVG coordinates
// eslint-disable-next-line react-refresh/only-export-components
export const DEMO_TELEMETRY_RECORDS = [
  // Room 501 (center x: 190, y: 150) -> Moderate signal (-62 dBm)
  {
    recordId: 'demo-tel-1',
    bssid: 'a4:2b:8c:11:50:01',
    ssid: 'CIIT-Student-5G',
    rssi: -61,
    frequency: 5180,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Room 501',
    floorPlanId: 'campus-building-fl5',
    x: 190,
    y: 150,
    timestampIso: '2026-11-10T09:15:00.000Z',
  },
  {
    recordId: 'demo-tel-2',
    bssid: 'a4:2b:8c:11:50:01',
    ssid: 'CIIT-Student-5G',
    rssi: -64,
    frequency: 5180,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Room 501',
    floorPlanId: 'campus-building-fl5',
    x: 210,
    y: 165,
    timestampIso: '2026-11-10T09:15:05.000Z',
  },
  // Server & Network NOC (center x: 190, y: 380) -> Strong signal (-44 dBm)
  {
    recordId: 'demo-tel-3',
    bssid: '00:1a:2b:3c:4d:01',
    ssid: 'CIIT-Core-NOC',
    rssi: -42,
    frequency: 5220,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Server & Network NOC',
    floorPlanId: 'campus-building-fl5',
    x: 190,
    y: 380,
    timestampIso: '2026-11-10T09:20:00.000Z',
  },
  {
    recordId: 'demo-tel-4',
    bssid: '00:1a:2b:3c:4d:01',
    ssid: 'CIIT-Core-NOC',
    rssi: -46,
    frequency: 5220,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Server & Network NOC',
    floorPlanId: 'campus-building-fl5',
    x: 175,
    y: 360,
    timestampIso: '2026-11-10T09:20:05.000Z',
  },
  // Computer Lab 1 (center x: 190, y: 630) -> Weak signal (-78 dBm)
  {
    recordId: 'demo-tel-5',
    bssid: 'c8:9c:1d:44:10:11',
    ssid: 'CIIT-Lab-WiFi',
    rssi: -76,
    frequency: 2437,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 1',
    floorPlanId: 'campus-building-fl5',
    x: 190,
    y: 630,
    timestampIso: '2026-11-10T09:25:00.000Z',
  },
  {
    recordId: 'demo-tel-6',
    bssid: 'c8:9c:1d:44:10:11',
    ssid: 'CIIT-Lab-WiFi',
    rssi: -80,
    frequency: 2437,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 1',
    floorPlanId: 'campus-building-fl5',
    x: 160,
    y: 650,
    timestampIso: '2026-11-10T09:25:05.000Z',
  },
  // Main Corridor (center x: 400, y: 400) -> Moderate signal (-65 dBm)
  {
    recordId: 'demo-tel-7',
    bssid: '00:1a:2b:3c:4d:01',
    ssid: 'CIIT-Student-5G',
    rssi: -65,
    frequency: 5180,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Main Corridor',
    floorPlanId: 'campus-building-fl5',
    x: 400,
    y: 400,
    timestampIso: '2026-11-10T09:28:00.000Z',
  },
  // Computer Lab 2 & Innovation Hub (center x: 710, y: 210) -> Strong signal (-48 dBm)
  {
    recordId: 'demo-tel-8',
    bssid: 'b4:fb:e4:88:20:02',
    ssid: 'CIIT-Innovation-5G',
    rssi: -47,
    frequency: 5240,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 2 & Innovation Hub',
    floorPlanId: 'campus-building-fl5',
    x: 710,
    y: 210,
    timestampIso: '2026-11-10T09:30:00.000Z',
  },
  {
    recordId: 'demo-tel-9',
    bssid: 'b4:fb:e4:88:20:02',
    ssid: 'CIIT-Innovation-5G',
    rssi: -49,
    frequency: 5240,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 2 & Innovation Hub',
    floorPlanId: 'campus-building-fl5',
    x: 735,
    y: 190,
    timestampIso: '2026-11-10T09:30:05.000Z',
  },
  // Faculty Lounge (center x: 585, y: 570) -> Moderate signal (-63 dBm)
  {
    recordId: 'demo-tel-10',
    bssid: 'd0:21:f9:77:30:03',
    ssid: 'CIIT-Faculty',
    rssi: -63,
    frequency: 5180,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Faculty Lounge',
    floorPlanId: 'campus-building-fl5',
    x: 585,
    y: 570,
    timestampIso: '2026-11-10T09:35:00.000Z',
  },
  // Conference 502 (center x: 835, y: 570) -> Dead Zone / Very Weak (-89 dBm)
  {
    recordId: 'demo-tel-11',
    bssid: 'd0:21:f9:77:30:03',
    ssid: 'CIIT-Faculty',
    rssi: -88,
    frequency: 2412,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Conference 502',
    floorPlanId: 'campus-building-fl5',
    x: 835,
    y: 570,
    timestampIso: '2026-11-10T09:40:00.000Z',
  },
  {
    recordId: 'demo-tel-12',
    bssid: 'd0:21:f9:77:30:03',
    ssid: 'CIIT-Faculty',
    rssi: -91,
    frequency: 2412,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Conference 502',
    floorPlanId: 'campus-building-fl5',
    x: 860,
    y: 600,
    timestampIso: '2026-11-10T09:40:05.000Z',
  },
];

// Sample manual community reports matching exact whms_mobile schema (PB05)
const DEMO_MANUAL_REPORTS = [
  {
    recordId: 'demo-rep-1',
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Conference 502',
    floorPlanId: 'campus-building-fl5',
    x: 835,
    y: 570,
    signal_quality: 'dead_zone',
    signalQuality: 'dead_zone',
    notes: 'Video calls drop consistently in the far-east corner of Conference 502.',
    timestampIso: '2026-11-10T09:42:00.000Z',
  },
  {
    recordId: 'demo-rep-2',
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 1',
    floorPlanId: 'campus-building-fl5',
    x: 190,
    y: 630,
    signal_quality: 'weak',
    signalQuality: 'weak',
    notes: 'High latency when all 40 workstations are connected during afternoon lab.',
    timestampIso: '2026-11-10T09:26:00.000Z',
  },
  {
    recordId: 'demo-rep-3',
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Room 501',
    floorPlanId: 'campus-building-fl5',
    x: 190,
    y: 150,
    signal_quality: 'moderate',
    signalQuality: 'moderate',
    notes: 'Stable connection near the podium, slightly weaker by the back row.',
    timestampIso: '2026-11-10T09:16:00.000Z',
  },
  {
    recordId: 'demo-rep-4',
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 2 & Innovation Hub',
    floorPlanId: 'campus-building-fl5',
    x: 710,
    y: 210,
    signal_quality: 'strong',
    signalQuality: 'strong',
    notes: 'Full 5GHz speeds right under AP-02 in the Innovation Hub.',
    timestampIso: '2026-11-10T09:31:00.000Z',
  },
];

function DashboardView() {
  const [useSampleData, setUseSampleData] = useState(false);

  // Convert sample records into Leaflet.heat [leafletLat, leafletLng, intensity] tuples
  const demoPoints = useMemo(() => {
    return DEMO_TELEMETRY_RECORDS.map((rec) => [
      svgYToLeafletLat(rec.y, 800),
      rec.x,
      normalizeRssiToIntensity(rec.rssi),
    ]);
  }, []);

  return (
    <div style={{ maxWidth: '1280px', margin: '0 auto', padding: '24px 16px' }}>
      {/* Header */}
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '20px',
          borderBottom: '2px solid #e2e8f0',
          paddingBottom: '16px',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '24px', color: '#0f172a' }}>
            WHMS - Wi-Fi Heat Map System
          </h1>
          <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '14px' }}>
            Spatial Wi-Fi Telemetry, Interactive Room Inspector &amp; Indoor Coverage Dashboard
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <Link
            to="/access-points"
            style={{
              padding: '8px 14px',
              color: '#0369a1',
              border: '1px solid #bae6fd',
              borderRadius: '4px',
              fontSize: '13px',
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Access Point Management
          </Link>
          <button
            type="button"
            onClick={() => setUseSampleData((prev) => !prev)}
            style={{
              padding: '8px 14px',
              backgroundColor: useSampleData ? '#0284c7' : '#f1f5f9',
              color: useSampleData ? '#ffffff' : '#334155',
              border: '1px solid #cbd5e1',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 600,
            }}
          >
            {useSampleData
              ? '✓ Showing Sample 5th Floor Telemetry & Reports'
              : 'Load Sample 5th Floor Telemetry'}
          </button>
        </div>
      </header>

      {/* Authentication & RBAC Session Card (PB01 & PB02) */}
      <AdminLogin />

      {/* RBAC Guarded Administrative Workspace Banner (PB02 Guard for PB03 & PB09) */}
      <AdminOnlyGate
        featureName="Floor Plan Management (PB03) & Access Point Management (PB09)"
        showDeniedBanner={false}
      >
        <div
          style={{
            padding: '10px 14px',
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: '6px',
            color: '#166534',
            fontSize: '13px',
            marginBottom: '16px',
          }}
        >
          <strong>Administrator Workspace Unlocked:</strong> You have verified RBAC privileges to
          manage Floor Plans (PB03) and register discovered BSSIDs in Access Point Management (PB09).
        </div>
      </AdminOnlyGate>

      {/* Primary Heat Map & Interactive Room Viewer (PB07 & PB05) */}
      <section>
        <div style={{ marginBottom: '12px' }}>
          <h2 style={{ margin: 0, fontSize: '18px', color: '#1e293b' }}>
            Live Floor Plan Heat Map &amp; Interactive Room Inspector
          </h2>
          <span style={{ fontSize: '13px', color: '#64748b' }}>
            Click any room on the 5th Floor map to inspect average RSSI (dBm), strongest BSSID, and
            community reports
          </span>
        </div>

        <HeatMapDashboard
          floorPlanUrl="/sample-floor-plan.svg"
          floorPlanBounds={[
            [0, 0],
            [800, 1000],
          ]}
          floorPlanId="campus-building-fl5"
          points={useSampleData ? demoPoints : null}
          telemetryRecords={useSampleData ? DEMO_TELEMETRY_RECORDS : null}
          manualReports={useSampleData ? DEMO_MANUAL_REPORTS : null}
          height="620px"
        />
      </section>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/" element={<DashboardView />} />
          <Route path="/dashboard" element={<DashboardView />} />
          <Route
            path="/access-points"
            element={
              <div style={{ maxWidth: '1280px', margin: '0 auto', padding: '24px 16px' }}>
                <AccessPointManager sampleTelemetryRecords={DEMO_TELEMETRY_RECORDS} />
              </div>
            }
          />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
