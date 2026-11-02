import { useState } from 'react';
import { useAuth } from '../context/useAuth';

/**
 * Admin Login Component
 * Provides credential inputs and displays active RBAC authorization status.
 */
export function AdminLogin() {
  const { currentUser, isAdmin, userRole, login, logout, error } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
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
          padding: '12px 16px',
          backgroundColor: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '6px',
          marginBottom: '16px',
        }}
      >
        <div>
          <span style={{ fontSize: '14px', color: '#1e293b' }}>
            Logged in as: <strong>{currentUser.email}</strong>
          </span>
          <span
            style={{
              marginLeft: '10px',
              padding: '2px 8px',
              borderRadius: '12px',
              fontSize: '12px',
              fontWeight: 'bold',
              backgroundColor: isAdmin ? '#dcfce7' : '#f1f5f9',
              color: isAdmin ? '#15803d' : '#475569',
            }}
          >
            {isAdmin ? 'ADMINISTRATOR' : `ROLE: ${userRole || 'USER'}`}
          </span>
        </div>
        <button
          onClick={handleLogout}
          style={{
            padding: '6px 14px',
            backgroundColor: '#dc2626',
            color: '#ffffff',
            border: 'none',
            borderRadius: '4px',
            cursor: 'pointer',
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
      <h3 style={{ margin: '0 0 12px 0', fontSize: '16px', color: '#0f172a' }}>
        Administrator Authentication
      </h3>
      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}
      >
        <input
          type="email"
          placeholder="Admin Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          style={{
            padding: '8px 12px',
            border: '1px solid #cbd5e1',
            borderRadius: '4px',
            minWidth: '220px',
          }}
        />
        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          style={{
            padding: '8px 12px',
            border: '1px solid #cbd5e1',
            borderRadius: '4px',
            minWidth: '180px',
          }}
        />
        <button
          type="submit"
          disabled={submitting}
          style={{
            padding: '8px 16px',
            backgroundColor: '#2563eb',
            color: '#ffffff',
            border: 'none',
            borderRadius: '4px',
            cursor: submitting ? 'not-allowed' : 'pointer',
            fontWeight: '600',
          }}
        >
          {submitting ? 'Verifying...' : 'Admin Sign In'}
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
