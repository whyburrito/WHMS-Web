import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { AuthProvider } from './context/AuthProvider';
import { useAuth } from './context/useAuth';
import { useTheme } from './hooks/useTheme';
import { AdminLogin } from './components/AdminLogin';
import { AdminOnlyGate } from './components/AuthGuards';
import FloorPlanManager from './components/FloorPlanManager';
import { CoverageReportsPanel } from './components/CoverageReportsPanel';
import { MeasurementHistoryTable } from './components/MeasurementHistoryTable';
import { AccessPointManager } from './components/AccessPointManager';
import './App.css';

function DashboardView() {
  const { currentUser, isAdmin } = useAuth();
  const { isDark, toggleTheme } = useTheme();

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
          borderBottom: '2px solid var(--border-color)',
          paddingBottom: '16px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: '24px', color: 'var(--text-primary)' }}>
              WHMS - IT Administrator Web Console
            </h1>
            <span
              style={{
                padding: '3px 8px',
                fontSize: '11px',
                fontWeight: '700',
                backgroundColor: 'var(--badge-dark-bg)',
                color: 'var(--badge-dark-text)',
                borderRadius: '4px',
              }}
            >
              ADMIN &amp; IT ONLY
            </span>
          </div>
          <p style={{ margin: '4px 0 0 0', color: 'var(--text-muted)', fontSize: '14px' }}>
            Spatial Wi-Fi Signal (dBm), Internet Speed (Mbps) &amp; Campus Coverage Analytics Portal
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={toggleTheme}
            className="ap-btn ap-btn--lg ap-btn--secondary"
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {isDark ? '☀ Light Mode' : '🌙 Dark Mode'}
          </button>

          {isAdmin && (
            <Link
              to="/access-points"
              className="ap-btn ap-btn--lg ap-btn--secondary"
            >
              Access Point Management
            </Link>
          )}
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
              <h2 style={{ margin: 0, fontSize: '18px', color: 'var(--text-primary)' }}>
                Live Floor Plan Heat Map &amp; Dual-Metric Room Inspector (dBm + Mbps)
              </h2>
              <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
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
              height="620px"
            />
          </section>

          <CoverageReportsPanel />

          <MeasurementHistoryTable />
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
                <AccessPointManager />
              </div>
            }
          />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
