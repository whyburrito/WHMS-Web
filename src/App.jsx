import { useMemo, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { AuthProvider } from './context/AuthProvider';
import { useAuth } from './context/useAuth';
import { AdminLogin } from './components/AdminLogin';
import { AdminOnlyGate } from './components/AuthGuards';
import FloorPlanManager from './components/FloorPlanManager';
import { CoverageReportsPanel } from './components/CoverageReportsPanel';
import { MeasurementHistoryTable } from './components/MeasurementHistoryTable';
import { AccessPointManager } from './components/AccessPointManager';
import {
  normalizeRssiToIntensity,
  normalizeSpeedToIntensity,
} from './hooks/useTelemetryData';
import { svgYToLeafletLat } from './data/campusRooms';
import './App.css';

// Sample telemetry records matching exact whms_mobile schema (PB04 RSSI + PB15 Speed/Latency)
const DEMO_TELEMETRY_RECORDS = [
  // Room 501 (center x: 190, y: 150) -> Moderate signal (-62 dBm), Moderate speed (18.4 Mbps)
  {
    recordId: 'demo-tel-1',
    bssid: 'a4:2b:8c:11:50:01',
    ssid: 'CIIT-Student-5G',
    rssi: -61,
    frequency: 5180,
    linkSpeedMbps: 433,
    downloadMbps: 19.2,
    latencyMs: 24,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Room 501',
    floorPlanId: 'campus-building-fl5',
    x: 190,
    y: 150,
    timestampIso: '2026-11-12T09:15:00.000Z',
  },
  {
    recordId: 'demo-tel-2',
    bssid: 'a4:2b:8c:11:50:01',
    ssid: 'CIIT-Student-5G',
    rssi: -64,
    frequency: 5180,
    linkSpeedMbps: 390,
    downloadMbps: 17.6,
    latencyMs: 28,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Room 501',
    floorPlanId: 'campus-building-fl5',
    x: 210,
    y: 165,
    timestampIso: '2026-11-12T09:15:05.000Z',
  },
  // Server & Network NOC (center x: 190, y: 380) -> Strong signal (-44 dBm), Fast speed (64.5 Mbps)
  {
    recordId: 'demo-tel-3',
    bssid: '00:1a:2b:3c:4d:01',
    ssid: 'CIIT-Core-NOC',
    rssi: -42,
    frequency: 5220,
    linkSpeedMbps: 866,
    downloadMbps: 68.0,
    latencyMs: 9,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Server & Network NOC',
    floorPlanId: 'campus-building-fl5',
    x: 190,
    y: 380,
    timestampIso: '2026-11-12T09:20:00.000Z',
  },
  {
    recordId: 'demo-tel-4',
    bssid: '00:1a:2b:3c:4d:01',
    ssid: 'CIIT-Core-NOC',
    rssi: -46,
    frequency: 5220,
    linkSpeedMbps: 866,
    downloadMbps: 61.0,
    latencyMs: 11,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Server & Network NOC',
    floorPlanId: 'campus-building-fl5',
    x: 175,
    y: 360,
    timestampIso: '2026-11-12T09:20:05.000Z',
  },
  // Computer Lab 1 (center x: 190, y: 630) -> Weak signal (-78 dBm), Slow speed (4.1 Mbps)
  {
    recordId: 'demo-tel-5',
    bssid: 'c8:9c:1d:44:10:11',
    ssid: 'CIIT-Lab-WiFi',
    rssi: -76,
    frequency: 2437,
    linkSpeedMbps: 72,
    downloadMbps: 4.5,
    latencyMs: 95,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 1',
    floorPlanId: 'campus-building-fl5',
    x: 190,
    y: 630,
    timestampIso: '2026-11-12T09:25:00.000Z',
  },
  {
    recordId: 'demo-tel-6',
    bssid: 'c8:9c:1d:44:10:11',
    ssid: 'CIIT-Lab-WiFi',
    rssi: -80,
    frequency: 2437,
    linkSpeedMbps: 54,
    downloadMbps: 3.7,
    latencyMs: 112,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 1',
    floorPlanId: 'campus-building-fl5',
    x: 160,
    y: 650,
    timestampIso: '2026-11-12T09:25:05.000Z',
  },
  // Main Corridor (center x: 400, y: 400) -> Moderate signal (-65 dBm), Moderate speed (22.0 Mbps)
  {
    recordId: 'demo-tel-7',
    bssid: '00:1a:2b:3c:4d:01',
    ssid: 'CIIT-Student-5G',
    rssi: -65,
    frequency: 5180,
    linkSpeedMbps: 300,
    downloadMbps: 22.0,
    latencyMs: 21,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Main Corridor',
    floorPlanId: 'campus-building-fl5',
    x: 400,
    y: 400,
    timestampIso: '2026-11-12T09:28:00.000Z',
  },
  // Computer Lab 2 & Innovation Hub (center x: 710, y: 210) -> Strong signal (-48 dBm), Fast speed (54.0 Mbps)
  {
    recordId: 'demo-tel-8',
    bssid: 'b4:fb:e4:88:20:02',
    ssid: 'CIIT-Innovation-5G',
    rssi: -47,
    frequency: 5240,
    linkSpeedMbps: 866,
    downloadMbps: 56.0,
    latencyMs: 12,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 2 & Innovation Hub',
    floorPlanId: 'campus-building-fl5',
    x: 710,
    y: 210,
    timestampIso: '2026-11-12T09:30:00.000Z',
  },
  {
    recordId: 'demo-tel-9',
    bssid: 'b4:fb:e4:88:20:02',
    ssid: 'CIIT-Innovation-5G',
    rssi: -49,
    frequency: 5240,
    linkSpeedMbps: 780,
    downloadMbps: 52.0,
    latencyMs: 14,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 2 & Innovation Hub',
    floorPlanId: 'campus-building-fl5',
    x: 735,
    y: 190,
    timestampIso: '2026-11-12T09:30:05.000Z',
  },
  // Faculty Lounge (center x: 585, y: 570) -> Good RF signal (-58 dBm) BUT Slow Congested Speed (2.8 Mbps)
  {
    recordId: 'demo-tel-10',
    bssid: 'd0:21:f9:77:30:03',
    ssid: 'CIIT-Faculty',
    rssi: -58,
    frequency: 5180,
    linkSpeedMbps: 400,
    downloadMbps: 2.8,
    latencyMs: 210,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Faculty Lounge',
    floorPlanId: 'campus-building-fl5',
    x: 585,
    y: 570,
    timestampIso: '2026-11-12T09:35:00.000Z',
  },
  // Conference 502 (center x: 835, y: 570) -> Dead Zone (-89.5 dBm), 0.0 Mbps offline timeout
  {
    recordId: 'demo-tel-11',
    bssid: 'd0:21:f9:77:30:03',
    ssid: 'CIIT-Faculty',
    rssi: -88,
    frequency: 2412,
    linkSpeedMbps: 6,
    downloadMbps: 0.4,
    latencyMs: 480,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Conference 502',
    floorPlanId: 'campus-building-fl5',
    x: 835,
    y: 570,
    timestampIso: '2026-11-12T09:40:00.000Z',
  },
  {
    recordId: 'demo-tel-12',
    bssid: 'd0:21:f9:77:30:03',
    ssid: 'CIIT-Faculty',
    rssi: -91,
    frequency: 2412,
    linkSpeedMbps: 1,
    downloadMbps: 0.0,
    latencyMs: null,
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Conference 502',
    floorPlanId: 'campus-building-fl5',
    x: 860,
    y: 600,
    timestampIso: '2026-11-12T09:40:05.000Z',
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
    notes: 'Video calls drop consistently in the far-east corner of Conference 502 (0 Mbps).',
    timestampIso: '2026-11-12T09:42:00.000Z',
  },
  {
    recordId: 'demo-rep-2',
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Faculty Lounge',
    floorPlanId: 'campus-building-fl5',
    x: 585,
    y: 570,
    signal_quality: 'weak',
    signalQuality: 'weak',
    notes: 'Full Wi-Fi bars in Faculty Lounge, but pages barely load (< 3 Mbps throughput).',
    timestampIso: '2026-11-12T09:36:00.000Z',
  },
  {
    recordId: 'demo-rep-3',
    campus: 'CIIT Main Campus',
    floor: '5th Floor',
    room: 'Computer Lab 1',
    floorPlanId: 'campus-building-fl5',
    x: 190,
    y: 630,
    signal_quality: 'weak',
    signalQuality: 'weak',
    notes: 'High latency when all 40 workstations are connected during afternoon lab.',
    timestampIso: '2026-11-12T09:26:00.000Z',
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
    notes: 'Full 5GHz speeds (> 50 Mbps) right under AP-02 in the Innovation Hub.',
    timestampIso: '2026-11-12T09:31:00.000Z',
  },
];

function DashboardView() {
  const { currentUser, isAdmin } = useAuth();
  const [useSampleData, setUseSampleData] = useState(false);

  // Convert sample records into Leaflet.heat [leafletLat, leafletLng, intensity] tuples
  const demoPoints = useMemo(() => {
    return DEMO_TELEMETRY_RECORDS.map((rec) => [
      svgYToLeafletLat(rec.y, 800),
      rec.x,
      normalizeRssiToIntensity(rec.rssi),
    ]);
  }, []);

  const demoSpeedPoints = useMemo(() => {
    return DEMO_TELEMETRY_RECORDS.map((rec) => [
      svgYToLeafletLat(rec.y, 800),
      rec.x,
      normalizeSpeedToIntensity(rec.downloadMbps),
    ]);
  }, []);

  // Strictly block regular (non-admin) authenticated users from viewing the Web Dashboard
  const isBlockedRegularUser = Boolean(currentUser && !isAdmin);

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
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h1 style={{ margin: 0, fontSize: '24px', color: '#0f172a' }}>
              WHMS - IT Administrator Web Console
            </h1>
            <span
              style={{
                padding: '3px 8px',
                fontSize: '11px',
                fontWeight: '700',
                backgroundColor: '#0f172a',
                color: '#ffffff',
                borderRadius: '4px',
              }}
            >
              ADMIN &amp; IT ONLY
            </span>
          </div>
          <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '14px' }}>
            Spatial Wi-Fi Signal (dBm), Internet Speed (Mbps) &amp; Room Coverage Analytics Dashboard
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          {/* CONDITIONALLY RENDER THE LINK ONLY FOR ADMINS */}
          {isAdmin && (
            <Link
              to="/access-points"
              style={{
                padding: '8px 14px',
                backgroundColor: '#f1f5f9',
                color: '#334155',
                border: '1px solid #cbd5e1',
                borderRadius: '4px',
                fontSize: '13px',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Access Point Management
            </Link>
          )}
          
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
              ? '✓ Showing Sample 5th Floor Signal & Speed Data'
              : 'Load Sample 5th Floor Signal & Speed Data'}
          </button>
        </div>
      </header>

      {/* Administrator Authentication Card (PB01 & PB02) */}
      <AdminLogin />

      {/* If a non-admin regular user account signs in on Web, strictly deny access */}
      {isBlockedRegularUser ? (
        <AdminOnlyGate featureName="the WHMS IT Administrator Web Console" showDeniedBanner={true}>
          {null}
        </AdminOnlyGate>
      ) : (
        <>
          <section>
            <div style={{ marginBottom: '12px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', color: '#1e293b' }}>
                Live Floor Plan Heat Map &amp; Dual-Metric Room Inspector (dBm + Mbps)
              </h2>
              <span style={{ fontSize: '13px', color: '#64748b' }}>
                Toggle between Signal Strength (RSSI dBm) and Internet Speed (Download Mbps), or click
                any room to inspect its BSSID, throughput, and community reports.
              </span>
            </div>

            <FloorPlanManager
              floorPlanBounds={[
                [0, 0],
                [800, 1000],
              ]}
              floorPlanId="campus-building-fl5"
              points={useSampleData ? demoPoints : null}
              speedPoints={useSampleData ? demoSpeedPoints : null}
              telemetryRecords={useSampleData ? DEMO_TELEMETRY_RECORDS : null}
              manualReports={useSampleData ? DEMO_MANUAL_REPORTS : null}
              height="620px"
            />
          </section>

          {/* Wi-Fi Coverage Reports & Export Section (PB12) */}
          <CoverageReportsPanel
            telemetryRecords={useSampleData ? DEMO_TELEMETRY_RECORDS : null}
            manualReports={useSampleData ? DEMO_MANUAL_REPORTS : null}
          />

          {/* Measurement History & Audit Log (PB13) */}
          <MeasurementHistoryTable
            telemetryRecords={useSampleData ? DEMO_TELEMETRY_RECORDS : null}
            manualReports={useSampleData ? DEMO_MANUAL_REPORTS : null}
          />
        </>
      )}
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