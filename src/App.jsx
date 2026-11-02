import { useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthProvider';
import { AdminLogin } from './components/AdminLogin';
import { HeatMapDashboard } from './components/HeatMapDashboard';
import './App.css';

// Representative Wi-Fi telemetry sample points across the floor plan (y, x, intensity)
// Used when testing visualization before live mobile devices push to Firestore
const DEMO_POINTS = [
  // Strong signal around AP-01 (Server NOC, y: 320, x: 190)
  [320, 190, 1.0],
  [310, 200, 0.95],
  [330, 180, 0.9],
  [350, 220, 0.85],
  // Strong signal around AP-02 (East Wing Lab 2, y: 140, x: 710)
  [140, 710, 1.0],
  [150, 730, 0.95],
  [130, 690, 0.9],
  [160, 750, 0.85],
  // Moderate signal in Room 501 (y: 130, x: 190)
  [130, 190, 0.65],
  [140, 210, 0.6],
  [110, 170, 0.55],
  // Moderate signal in Central Corridor (y: 400, x: 400)
  [400, 400, 0.65],
  [450, 400, 0.6],
  [300, 400, 0.55],
  // Weak / Dead Zone in East Conference 502 corner (y: 650, x: 880)
  [650, 880, 0.15],
  [670, 900, 0.12],
  [690, 910, 0.1],
  // Weak signal in South Computer Lab 1 (y: 680, x: 120)
  [680, 120, 0.25],
  [700, 100, 0.18],
];

function DashboardView() {
  const [useSampleData, setUseSampleData] = useState(false);

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 16px' }}>
      {/* Header */}
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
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
            Spatial Wi-Fi Telemetry &amp; Indoor Coverage Analysis Dashboard
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button
            onClick={() => setUseSampleData((prev) => !prev)}
            style={{
              padding: '8px 14px',
              backgroundColor: useSampleData ? '#0284c7' : '#f1f5f9',
              color: useSampleData ? '#ffffff' : '#334155',
              border: '1px solid #cbd5e1',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 500,
            }}
          >
            {useSampleData ? '✓ Showing Sample RF Telemetry' : 'Switch to Sample Points'}
          </button>
        </div>
      </header>

      {/* Admin Authentication Card */}
      <AdminLogin />

      {/* Primary Heat Map Component */}
      <section>
        <div style={{ marginBottom: '12px' }}>
          <h2 style={{ margin: 0, fontSize: '18px', color: '#1e293b' }}>
            Live Floor Plan Heat Map Layer
          </h2>
          <span style={{ fontSize: '13px', color: '#64748b' }}>
            Rendered over custom indoor SVG floor plan (L.CRS.Simple) without external web tiles
          </span>
        </div>

        <HeatMapDashboard
          floorPlanUrl="/sample-floor-plan.svg"
          floorPlanBounds={[
            [0, 0],
            [800, 1000],
          ]}
          floorPlanId="campus-building-fl5"
          points={useSampleData ? DEMO_POINTS : null}
          height="650px"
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
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
