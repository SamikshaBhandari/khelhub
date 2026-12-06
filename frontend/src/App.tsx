import { useEffect, useRef, useState } from 'react';
import { AccountDialog } from './features/account/AccountDialog';
import { AdminDashboard } from './features/admin/AdminDashboard';
import { AuthDialog } from './features/auth/AuthDialog';
import { OwnerPendingDashboard } from './features/owner/OwnerPendingDashboard';
import { OwnerDashboard } from './features/owner/OwnerDashboard';
import { PlayerAccountDashboard } from './features/player/PlayerAccountDashboard';
import { PlayerDashboard } from './features/player/PlayerDashboard';
import { SiteFooter } from './shared/SiteFooter';
import { apiRequest } from './api';
import type { User } from './api';
import './App.css';

type AppView = 'home' | 'player-dashboard' | 'owner-dashboard' | 'owner-pending-dashboard' | 'admin-dashboard';

function getDashboardView(role: string | null): AppView {
  if (role === 'owner') return 'owner-dashboard';
  if (role === 'admin') return 'admin-dashboard';
  if (role === 'owner_pending') return 'owner-pending-dashboard';
  if (!role) return 'home';
  return 'player-dashboard';
}

function getRoleLabel(role: string): string {
  if (role === 'admin') return 'Administrator';
  if (role === 'owner') return 'Venue owner';
  if (role === 'owner_pending') return 'Owner application pending';
  return 'Player account';
}

function isUser(value: unknown): value is User {
  if (typeof value !== 'object' || value === null) return false;
  return 'id' in value &&
    'name' in value &&
    'email' in value &&
    'role' in value &&
    typeof value.id === 'number' &&
    typeof value.name === 'string' &&
    typeof value.email === 'string' &&
    typeof value.role === 'string';
}

function getSavedUser(): User | null {
  const savedUser = localStorage.getItem('khelhub_user');
  if (!savedUser) return null;
  try {
    const parsed: unknown = JSON.parse(savedUser);
    if (isUser(parsed)) return parsed;
    localStorage.removeItem('khelhub_user');
  } catch {
    localStorage.removeItem('khelhub_user');
  }
  return null;
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('khelhub_token') ?? '');
  const [user, setUser] = useState<User | null>(getSavedUser);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authNotice, setAuthNotice] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const [activeView, setActiveView] = useState<AppView>(() => getDashboardView(user?.role ?? null));
  const handledSessionExpiry = useRef(false);

  const openAuth = (mode: 'login' | 'register') => {
    setAuthMode(mode);
    setAuthNotice('');
    setAuthOpen(true);
  };

  const handleLogin = (nextToken: string, nextUser: User) => {
    handledSessionExpiry.current = false;
    localStorage.setItem('khelhub_token', nextToken);
    localStorage.setItem('khelhub_user', JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
    setActiveView(getDashboardView(nextUser.role));
    setAuthOpen(false);
    setAuthNotice('');
  };

  const updateUser = (nextUser: User) => {
    localStorage.setItem('khelhub_user', JSON.stringify(nextUser));
    setUser(nextUser);
  };

  const logout = async () => {
    try {
      await apiRequest<{ message: string }>('/auth/logout', { method: 'POST' });
    } catch (error) {
      console.error('Could not revoke the server session during sign-out:', error);
    } finally {
      localStorage.removeItem('khelhub_token');
      localStorage.removeItem('khelhub_user');
      setToken('');
      setUser(null);
      setActiveView('home');
      setAccountOpen(false);
      setAuthNotice('');
      handledSessionExpiry.current = false;
    }
  };

  useEffect(() => {
    const handleSessionRefreshed = (event: Event) => {
      const session = (event as CustomEvent<{ token: string; user: User }>).detail;
      if (!session) return;
      setToken(session.token);
      setUser(session.user);
      setActiveView(getDashboardView(session.user.role));
    };

    const handleSessionExpired = () => {
      if (!localStorage.getItem('khelhub_token') || handledSessionExpiry.current) return;
      handledSessionExpiry.current = true;
      localStorage.removeItem('khelhub_token');
      localStorage.removeItem('khelhub_user');
      setToken('');
      setUser(null);
      setActiveView('home');
      setAccountOpen(false);
      setAuthMode('login');
      setAuthNotice('Your session expired. Please sign in again to continue.');
      setAuthOpen(true);
    };

    window.addEventListener('khelhub:session-refreshed', handleSessionRefreshed);
    window.addEventListener('khelhub:session-expired', handleSessionExpired);
    return () => {
      window.removeEventListener('khelhub:session-refreshed', handleSessionRefreshed);
      window.removeEventListener('khelhub:session-expired', handleSessionExpired);
    };
  }, []);

  const isOwner = user?.role === 'owner';
  const isAdmin = user?.role === 'admin';
  const isOwnerPending = user?.role === 'owner_pending';
  const canUsePlayerDashboard = user?.role === 'user';
  const isStandaloneView = authOpen || accountOpen;
  const content = activeView === 'owner-dashboard' && isOwner
    ? <OwnerDashboard token={token} />
    : activeView === 'admin-dashboard' && isAdmin
      ? <AdminDashboard token={token} />
      : activeView === 'owner-pending-dashboard' && user?.role === 'owner_pending'
        ? <OwnerPendingDashboard user={user} />
      : activeView === 'player-dashboard' && canUsePlayerDashboard && user
        ? <PlayerAccountDashboard token={token} user={user} />
        : (
          <PlayerDashboard
            token={canUsePlayerDashboard ? token : ''}
            onRequireLogin={() => openAuth('login')}
            readOnly={Boolean(user && user.role !== 'user')}
          />
        );

  return (
    <div className={`app-shell ${isStandaloneView ? 'standalone-shell' : ''}`} id="top">
      {!isStandaloneView && <header className="topbar">
        <a className="brand" href="#" aria-label="KhelHub home">
          <span className="brand-mark">K</span>
          <span>Khel<span>Hub</span></span>
        </a>
        <div className="topbar-actions">
          {user && (
            <nav className="primary-nav" aria-label="Main navigation">
              <button
                className={`nav-link ${activeView === 'home' ? 'active-nav-link' : ''}`}
                aria-current={activeView === 'home' ? 'page' : undefined}
                onClick={() => setActiveView('home')}
              >
                Explore grounds
              </button>
              {canUsePlayerDashboard && (
                <button
                  className={`nav-link ${activeView === 'player-dashboard' ? 'active-nav-link' : ''}`}
                  aria-current={activeView === 'player-dashboard' ? 'page' : undefined}
                  onClick={() => setActiveView('player-dashboard')}
                >
                  Player dashboard
                </button>
              )}
              {isOwner && (
                <button
                  className={`nav-link ${activeView === 'owner-dashboard' ? 'active-nav-link' : ''}`}
                  aria-current={activeView === 'owner-dashboard' ? 'page' : undefined}
                  onClick={() => setActiveView('owner-dashboard')}
                >
                  Owner dashboard
                </button>
              )}
              {isAdmin && (
                <button
                  className={`nav-link ${activeView === 'admin-dashboard' ? 'active-nav-link' : ''}`}
                  aria-current={activeView === 'admin-dashboard' ? 'page' : undefined}
                  onClick={() => setActiveView('admin-dashboard')}
                >
                  Admin dashboard
                </button>
              )}
              {isOwnerPending && (
                <button
                  className={`nav-link ${activeView === 'owner-pending-dashboard' ? 'active-nav-link' : ''}`}
                  aria-current={activeView === 'owner-pending-dashboard' ? 'page' : undefined}
                  onClick={() => setActiveView('owner-pending-dashboard')}
                >
                  Application status
                </button>
              )}
            </nav>
          )}
          {user && (
            <div className="account-actions">
              <button className="profile-chip" onClick={() => setAccountOpen(true)} aria-label="Open your profile">
                <span className="profile-avatar">{user.name.trim().slice(0, 1).toUpperCase()}</span>
                <span className="profile-summary">
                  <strong>{user.name}</strong>
                  <small>{getRoleLabel(user.role)}</small>
                </span>
              </button>
              <button className="button button-outline button-small" onClick={() => void logout()}>Sign out</button>
            </div>
          )}
          {!user && (
            <div className="account-actions">
              <button className="button button-outline button-small" onClick={() => openAuth('login')}>Sign in</button>
              <button className="button button-primary button-small" onClick={() => openAuth('register')}>Create account</button>
            </div>
          )}
        </div>
      </header>}

      {authOpen && (
        <AuthDialog
          initialMode={authMode}
          initialNotice={authNotice}
          onClose={() => {
            setAuthOpen(false);
            setAuthNotice('');
          }}
          onLoggedIn={handleLogin}
        />
      )}
      {accountOpen && token && user && (
        <AccountDialog
          token={token}
          user={user}
          onClose={() => setAccountOpen(false)}
          onUserUpdated={updateUser}
        />
      )}
      <div hidden={isStandaloneView}>
        {content}
        <SiteFooter
          role={
            activeView === 'owner-dashboard'
              ? 'owner'
              : activeView === 'admin-dashboard'
                ? 'admin'
                : activeView === 'player-dashboard'
                  ? 'player-dashboard'
                  : activeView === 'owner-pending-dashboard'
                    ? 'owner-pending-dashboard'
                    : null
          }
        />
      </div>
    </div>
  );
}

export default App;
