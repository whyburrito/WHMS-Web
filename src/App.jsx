import { useState } from 'react';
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
  SCOUTED_STUDENT_ACCESS_POINTS,
  SCOUTED_STUDENT_TELEMETRY,
} from './data/campusRooms';
import './App.css';

function DashboardView() {
  const { currentUser, isAdmin } = useAuth();
  const [useSampleData, setUseSampleData] = useState(false);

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
            Spatial Wi-Fi Signal (dBm), Internet Speed (Mbps) &amp; Campus Coverage Analytics Portal
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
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
              ? '✓ Campus Survey Dataset (Student_CIIT)'
              : 'Load Campus Survey Dataset (Student_CIIT)'}
          </button>
        </div>
      </header>

      <AdminLogin />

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
                Switch between campus floors, toggle between Signal Strength (RSSI dBm) and Internet Speed
                (Download Mbps), or click any room to inspect its strongest BSSID and throughput.
              </span>
            </div>

            <FloorPlanManager
              floorPlanBounds={[
                [0, 0],
                [800, 1000],
              ]}
              floorPlanId="campus-building-fl6"
              telemetryRecords={useSampleData ? SCOUTED_STUDENT_TELEMETRY : null}
              manualReports={useSampleData ? [] : null}
              accessPoints={useSampleData ? SCOUTED_STUDENT_ACCESS_POINTS : []}
              height="620px"
            />
          </section>

          <CoverageReportsPanel
            telemetryRecords={useSampleData ? SCOUTED_STUDENT_TELEMETRY : null}
            manualReports={useSampleData ? [] : null}
          />

          <MeasurementHistoryTable
            telemetryRecords={useSampleData ? SCOUTED_STUDENT_TELEMETRY : null}
            manualReports={useSampleData ? [] : null}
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
                <AccessPointManager sampleTelemetryRecords={SCOUTED_STUDENT_TELEMETRY} />
              </div>
            }
          />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
