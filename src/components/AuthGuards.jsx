import { useAuth } from '../context/useAuth';
import { AdminLogin } from './AdminLogin';

/**
 * ProtectedRoute Guard (PB01)
 * Ensures a user is authenticated before rendering child content.
 * Displays the sign-in/registration card and a clear notice when unauthenticated.
 */
export function ProtectedRoute({ children, fallbackMessage = 'Please sign in to access this WHMS feature.' }) {
  const { currentUser, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ padding: '16px', color: '#475569', fontSize: '14px' }}>
        Verifying authentication session...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div
        style={{
          padding: '16px',
          backgroundColor: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderRadius: '6px',
          marginBottom: '16px',
        }}
      >
        <p style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#334155', fontWeight: 500 }}>
          {fallbackMessage}
        </p>
        <AdminLogin />
      </div>
    );
  }

  return children;
}

/**
 * AdminOnlyGate Guard (PB02 - Role-Based Access Control)
 * Restricts administrative features (Floor Plan Management PB03, Access Point Management PB09)
 * strictly to verified Administrators (isAdmin === true).
 */
export function AdminOnlyGate({
  children,
  featureName = 'Administrative Management',
  showDeniedBanner = true,
}) {
  const { currentUser, isAdmin, userRole, loading } = useAuth();

  if (loading) {
    return null;
  }

  if (!currentUser || !isAdmin) {
    if (!showDeniedBanner) {
      return null;
    }

    return (
      <div
        style={{
          padding: '14px 16px',
          backgroundColor: '#fef2f2',
          border: '1px solid #fecaca',
          borderRadius: '6px',
          color: '#991b1b',
          fontSize: '13px',
          marginBottom: '16px',
        }}
      >
        <strong>Access Denied — Administrator Privileges Required:</strong>{' '}
        <span>
          {currentUser
            ? `Your account (${currentUser.email}) is signed in with role "${(userRole || 'user').toUpperCase()}". Only verified Administrators can access ${featureName}.`
            : `Please sign in with a verified Administrator account to access ${featureName}.`}
        </span>
      </div>
    );
  }

  return children;
}

export default AdminOnlyGate;
