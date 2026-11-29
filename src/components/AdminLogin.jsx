import { useState } from 'react';
import { useAuth } from '../context/useAuth';

/**
 * WHMS Administrator Authentication Card
 * The Web Dashboard is strictly restricted to IT Administrators and System Managers.
 * Regular campus users use the WHMS Mobile Android application to submit scans and reports.
 */
export function AdminLogin() {
  const { currentUser, isAdmin, login, logout, error } = useAuth();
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
          backgroundColor: isAdmin ? 'var(--bg-surface)' : '#fef2f2',
          border: isAdmin ? '1px solid var(--border-color)' : '1px solid #fecaca',
          borderRadius: '6px',
          marginBottom: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '14px', color: isAdmin ? 'var(--text-primary)' : '#1e293b' }}>
            Signed in as: <strong>{currentUser.email}</strong>
          </span>
          <span
            style={{
              padding: '3px 10px',
              borderRadius: '12px',
              fontSize: '12px',
              fontWeight: '700',
              letterSpacing: '0.02em',
              backgroundColor: isAdmin ? 'var(--cond-strong-bg)' : 'var(--cond-dead-bg)',
              color: isAdmin ? 'var(--cond-strong-text)' : 'var(--cond-dead-text)',
              border: isAdmin ? '1px solid var(--cond-strong-border)' : '1px solid var(--cond-dead-border)',
            }}
          >
            {isAdmin ? 'IT ADMINISTRATOR' : 'UNAUTHORIZED ROLE (REGULAR USER)'}
          </span>
          <span style={{ fontSize: '12px', color: isAdmin ? 'var(--text-muted)' : '#991b1b' }}>
            {isAdmin
              ? 'Full IT Admin access to Heat Map Analytics, Floor Plans & Access Point Management.'
              : `This web portal is strictly for IT Administrators. Regular users must use the WHMS Mobile App. (UID: ${currentUser.uid})`}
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
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border-color)',
        borderRadius: '6px',
        marginBottom: '16px',
      }}
    >
      <div style={{ marginBottom: '12px' }}>
        <h3 style={{ margin: 0, fontSize: '16px', color: 'var(--text-primary)' }}>
          IT Administrator &amp; Network Manager Sign In
        </h3>
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
          Restricted Portal — Only verified IT Administrator accounts are authorized to access the WHMS Web Console.
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', textAlign: 'left' }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
            ADMINISTRATOR EMAIL
          </span>
          <input
            type="email"
            placeholder="e.g., admin@ciit.edu.ph"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={{
              padding: '8px 12px',
              border: '1px solid var(--border-strong)',
              borderRadius: '4px',
              minWidth: '250px',
              fontSize: '13px',
            }}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
            PASSWORD
          </span>
          <input
            type="password"
            placeholder="Administrator Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={{
              padding: '8px 12px',
              border: '1px solid var(--border-strong)',
              borderRadius: '4px',
              minWidth: '190px',
              fontSize: '13px',
            }}
          />
        </label>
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
            fontSize: '13px',
          }}
        >
          {submitting ? 'Verifying Credentials...' : 'Admin Sign In'}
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
