import { type FormEvent, useState } from 'react';
import { apiRequest } from '../../api';
import type { User } from '../../api';

type AuthDialogProps = {
  initialMode: 'login' | 'register';
  onClose: () => void;
  onLoggedIn: (token: string, user: User) => void;
};

type AuthMode = 'login' | 'register' | 'verify';
type AccountType = 'player' | 'owner';

export function AuthDialog({ initialMode, onClose, onLoggedIn }: AuthDialogProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [accountType, setAccountType] = useState<AccountType>('player');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [confirmedDetails, setConfirmedDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const clearMessages = () => {
    setError('');
    setSuccess('');
  };

  const handleRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearMessages();
    if (password !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }
    if (!confirmedDetails) {
      setError('Please confirm your details before creating an account.');
      return;
    }
    setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, phone, accountType }),
      });
      setMode('verify');
      setSuccess(result.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not create your account.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email, otp }),
      });
      setMode('login');
      setSuccess(result.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not verify your email.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const result = await apiRequest<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onLoggedIn(result.token, result.user);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not sign you in.');
    } finally {
      setBusy(false);
    }
  };

  const changeMode = (nextMode: AuthMode) => {
    clearMessages();
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className={`login-modal auth-modal auth-${mode}`} role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="modal-close" onClick={onClose} aria-label="Close dialog">×</button>
        <button type="button" className="auth-back" onClick={onClose}>
          <span aria-hidden="true">←</span> Back to home
        </button>
        <div className="auth-heading">
          <div className="brand auth-brand" aria-label="KhelHub">
            <span className="brand-mark">K</span>
            <span>Khel<span>Hub</span></span>
          </div>
          <p className="eyebrow">{mode === 'verify' ? 'ONE LAST STEP' : mode === 'register' ? 'JOIN YOUR LOCAL GAME' : 'GOOD TO SEE YOU AGAIN'}</p>
          <h2 id="auth-title">
            {mode === 'register' ? 'Create your account' : mode === 'verify' ? 'Verify your email' : 'Welcome back'}
          </h2>
          <p className="login-subtitle">
            {mode === 'register'
              ? 'Choose Player or Venue Owner. Admin accounts are set up separately; venue owners need approval.'
              : mode === 'verify'
                ? `Enter the 6-digit code sent to ${email}.`
                : 'Sign in to continue to your KhelHub account.'}
          </p>
        </div>

        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {success && <div className="notice" role="status">{success}</div>}

        {mode === 'register' && (
          <form className="login-form auth-form" onSubmit={(event) => void handleRegister(event)}>
            <div className="role-picker" aria-label="Choose account type">
              <button
                type="button"
                className={`role-option ${accountType === 'player' ? 'selected' : ''}`}
                aria-pressed={accountType === 'player'}
                onClick={() => setAccountType('player')}
              >
                <span className="role-icon" aria-hidden="true">♟</span>
                <span className="role-copy"><strong>Player</strong><small>Book futsal grounds</small></span>
              </button>
              <button
                type="button"
                className={`role-option ${accountType === 'owner' ? 'selected' : ''}`}
                aria-pressed={accountType === 'owner'}
                onClick={() => setAccountType('owner')}
              >
                <span className="role-icon role-icon-building" aria-hidden="true">▥</span>
                <span className="role-copy"><strong>Venue owner</strong><small>Requires approval</small></span>
              </button>
            </div>
            <p className="role-note">
              {accountType === 'player'
                ? 'Player accounts can browse grounds, book games, and leave reviews.'
                : 'Use a separate owner account for your venue. An administrator must approve it before you can manage grounds. One owner account can manage multiple grounds you own.'}
            </p>
            <div className="auth-field-grid">
              <label>
                Full name
                <input autoComplete="name" placeholder="Enter your full name" required value={name} onChange={(event) => setName(event.target.value)} />
              </label>
              <label>
                Phone
                <input type="tel" autoComplete="tel" placeholder="9800000112" required value={phone} onChange={(event) => setPhone(event.target.value)} />
              </label>
              <label className="auth-wide-field">
                Email
                <input type="email" autoComplete="email" placeholder="samiksha@gmail.com" required value={email} onChange={(event) => setEmail(event.target.value)} />
              </label>
              <label>
                Password
                <input type="password" autoComplete="new-password" minLength={6} placeholder="At least 6 characters" required value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
              <label>
                Confirm password
                <input type="password" autoComplete="new-password" minLength={6} placeholder="Repeat password" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              </label>
            </div>
            <label className="policy-check">
              <input type="checkbox" checked={confirmedDetails} onChange={(event) => setConfirmedDetails(event.target.checked)} />
              <span>I confirm these details are correct and will follow venue booking rules.</span>
            </label>
            <button className="button button-primary login-submit" disabled={busy}>
              {busy ? 'Creating account…' : 'Create account'}
            </button>
          </form>
        )}

        {mode === 'verify' && (
          <form className="login-form" onSubmit={(event) => void handleVerify(event)}>
            <label>
              Email
              <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <label>
              Verification code
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                pattern="[0-9]{6}"
                placeholder="Enter 6-digit code"
                required
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, ''))}
              />
            </label>
            <button className="button button-primary login-submit" disabled={busy || otp.length !== 6}>
              {busy ? 'Verifying…' : 'Verify email'}
            </button>
            <p className="login-hint">Check your inbox and spam folder. Your account is saved after registration.</p>
          </form>
        )}

        {mode === 'login' && (
          <form className="login-form" onSubmit={(event) => void handleLogin(event)}>
            <label>
              Email
              <input type="email" autoComplete="email" placeholder="samiksha@gmail.com" required value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <label>
              Password
              <input type="password" autoComplete="current-password" placeholder="Enter your password" required value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <button className="button button-primary login-submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            <p className="login-hint">Your dashboard is based on the role assigned to your account.</p>
          </form>
        )}

        {mode !== 'verify' && (
          <div className="auth-switch">
            {mode === 'login' ? (
              <>
                New to KhelHub? <button type="button" className="text-button" onClick={() => changeMode('register')}>Create an account</button>
              </>
            ) : (
              <>
                Already registered? <button type="button" className="text-button" onClick={() => changeMode('login')}>Sign in</button>
              </>
            )}
          </div>
        )}
        {mode === 'verify' && (
          <div className="auth-switch">
            Wrong email? <button type="button" className="text-button" onClick={() => changeMode('register')}>Go back</button>
          </div>
        )}
      </section>
    </div>
  );
}
