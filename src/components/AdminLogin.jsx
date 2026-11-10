import { useState } from 'react';
import { useAuth } from '../context/useAuth';

/**
 * WHMS Authentication & RBAC Session Bar (PB01 & PB02)
 * Allows both Standard Users and Administrators to Sign In or Register,
 * and displays the verified RBAC role badge (ADMINISTRATOR vs STANDARD USER).
 */
export function AdminLogin() {
  const { currentUser, isAdmin, userRole, login, register, logout, error } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await register(email, password);
      } else {
        await login(email, password);
      }
      setPassword('');
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setLocalError(null);
    try {
      await logout();
    } catch (err) {
      setLocalError(err.message);
    }
  };

  if (currentUser) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '12px 16px',
          backgroundColor: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '6px',
          marginBottom: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '14px', color: '#1e293b' }}>
            Signed in as: <strong>{currentUser.email}</strong>
          </span>
          <span
            style={{
              padding: '3px 10px',
              borderRadius: '12px',
              fontSize: '12px',
              fontWeight: '700',
              letterSpacing: '0.02em',
              backgroundColor: isAdmin ? '#dcfce7' : '#dbeafe',
              color: isAdmin ? '#15803d' : '#1d4ed8',
              border: isAdmin ? '1px solid #86efac' : '1px solid #bfdbfe',
            }}
          >
            {isAdmin ? 'ADMINISTRATOR' : `STANDARD USER (${(userRole || 'user').toUpperCase()})`}
          </span>
          <span style={{ fontSize: '12px', color: '#64748b' }}>
            {isAdmin
              ? 'Full access to Floor Plan & Access Point Management enabled.'
              : 'Read-only access to administrative management; full access to Heat Map Viewer.'}
          </span>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          style={{
            padding: '6px 14px',
            backgroundColor: '#dc2626',
            color: '#ffffff',
            border: 'none',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '13px',
            fontWeight: '600',
          }}
        >
          Sign Out
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        padding: '16px',
        backgroundColor: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '6px',
        marginBottom: '16px',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '12px',
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: '16px', color: '#0f172a' }}>
            {mode === 'register' ? 'Create WHMS Account' : 'WHMS Account Sign In'}
          </h3>
          <span style={{ fontSize: '12px', color: '#64748b' }}>
            {mode === 'register'
              ? 'Register as a campus user (role defaults to STANDARD USER in Firestore users/{uid})'
              : 'Sign in as a Standard User or verified Administrator'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setLocalError(null);
            }}
            style={{
              padding: '5px 12px',
              fontSize: '12px',
              fontWeight: '600',
              borderRadius: '4px',
              border: '1px solid #cbd5e1',
              backgroundColor: mode === 'login' ? '#0f172a' : '#f8fafc',
              color: mode === 'login' ? '#ffffff' : '#334155',
              cursor: 'pointer',
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setLocalError(null);
            }}
            style={{
              padding: '5px 12px',
              fontSize: '12px',
              fontWeight: '600',
              borderRadius: '4px',
              border: '1px solid #cbd5e1',
              backgroundColor: mode === 'register' ? '#0f172a' : '#f8fafc',
              color: mode === 'register' ? '#ffffff' : '#334155',
              cursor: 'pointer',
            }}
          >
            Register
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}
      >
        <input
          type="email"
          placeholder="Campus or Admin Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          style={{
            padding: '8px 12px',
            border: '1px solid #cbd5e1',
            borderRadius: '4px',
            minWidth: '230px',
            fontSize: '13px',
          }}
        />
        <input
          type="password"
          placeholder="Password (min 6 chars)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={6}
          style={{
            padding: '8px 12px',
            border: '1px solid #cbd5e1',
            borderRadius: '4px',
            minWidth: '180px',
            fontSize: '13px',
          }}
        />
        <button
          type="submit"
          disabled={submitting}
          style={{
            padding: '8px 16px',
            backgroundColor: mode === 'register' ? '#059669' : '#2563eb',
            color: '#ffffff',
            border: 'none',
            borderRadius: '4px',
            cursor: submitting ? 'not-allowed' : 'pointer',
            fontWeight: '600',
            fontSize: '13px',
          }}
        >
          {submitting
            ? mode === 'register'
              ? 'Creating Account...'
              : 'Signing In...'
            : mode === 'register'
              ? 'Register Account'
              : 'Sign In'}
        </button>
      </form>
      {(localError || error) && (
        <p style={{ color: '#dc2626', fontSize: '13px', margin: '8px 0 0 0' }}>
          {localError || error}
        </p>
      )}
    </div>
  );
}

export default AdminLogin;
