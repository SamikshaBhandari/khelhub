import { type FormEvent, useEffect, useState } from 'react';
import { FiArrowLeft } from 'react-icons/fi';
import { apiRequest, authHeaders } from '../../api';
import type { Profile, User } from '../../api';

type AccountDialogProps = {
  token: string;
  user: User;
  onClose: () => void;
  onUserUpdated: (user: User) => void;
  onAccountDeleted: () => void;
};

function getRoleName(role: string): string {
  if (role === 'admin') return 'Administrator';
  if (role === 'owner') return 'Venue owner';
  if (role === 'owner_pending') return 'Owner application pending';
  return 'Player';
}

export function AccountDialog({ token, user, onClose, onUserUpdated, onAccountDeleted }: AccountDialogProps) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void apiRequest<{ user: Profile }>('/user/profile', { headers: authHeaders(token) })
      .then(({ user: result }) => {
        if (!active) return;
        setProfile(result);
        setName(result.name);
        setPhone(result.phone ?? '');
        setAddress(result.address ?? '');
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'We could not load your profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await apiRequest<{ user: Profile }>('/user/profile', {
        method: 'PUT',
        headers: authHeaders(token),
        body: JSON.stringify({ name, phone, address }),
      });
      setProfile(result.user);
      onUserUpdated(result.user);
      setNotice('Your profile has been updated.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not update your profile.');
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>('/auth/change-password', {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setNotice(result.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not change your password.');
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm(
      'Permanently delete your account? Accounts with ground or booking history cannot be deleted.',
    )) return;

    setError('');
    setNotice('');
    setBusy(true);
    try {
      await apiRequest<{ message: string }>('/user/profile', {
        method: 'DELETE',
        headers: authHeaders(token),
      });
      onAccountDeleted();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not delete your account.');
      setBusy(false);
    }
  };

  return (
    <main className="standalone-page account-page">
      <button type="button" className="page-back-link" onClick={onClose}>
        <FiArrowLeft aria-hidden="true" /> Back to dashboard
      </button>
      <section className="bookings-modal account-modal account-page-card" aria-labelledby="account-title">
        <p className="eyebrow">ACCOUNT SETTINGS</p>
        <h2 id="account-title">Your profile</h2>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {notice && <div className="notice" role="status">{notice}</div>}
        {loading ? (
          <div className="loading-state"><span className="spinner" /> Loading your profile…</div>
        ) : profile ? (
          <>
            <div className="profile-role-row">
              <span className="profile-role-tag">{getRoleName(profile.role)}</span>
              <span className="profile-verified">{profile.is_verified ? 'Email verified' : 'Email not verified'}</span>
            </div>
            <div className="account-sections">
              <form className="login-form" onSubmit={(event) => void saveProfile(event)}>
                <label>
                  Full name
                  <input required value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                <label>
                  Email address
                  <input value={profile.email} disabled />
                </label>
                <label>
                  Phone
                  <input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
                </label>
                <label>
                  Address
                  <input value={address} onChange={(event) => setAddress(event.target.value)} />
                </label>
                <button className="button button-primary login-submit" disabled={busy}>Save profile</button>
              </form>

              <form className="login-form account-password-form" onSubmit={(event) => void changePassword(event)}>
                <h3>Change password</h3>
                <label>
                  Current password
                  <input type="password" autoComplete="current-password" minLength={6} required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
                </label>
                <label>
                  New password
                  <input type="password" autoComplete="new-password" minLength={6} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
                </label>
                <button className="button button-outline login-submit" disabled={busy}>Update password</button>
              </form>
            </div>
            {profile.role !== 'admin' && (
              <section className="account-delete-section" aria-labelledby="delete-account-title">
                <h3 id="delete-account-title">Delete account</h3>
                <p>Accounts with ground or booking history are protected to preserve venue and reservation records.</p>
                <button className="button button-outline reject-button" disabled={busy} onClick={() => void deleteAccount()}>
                  Delete my account
                </button>
              </section>
            )}
          </>
        ) : null}
      </section>
    </main>
  );
}
