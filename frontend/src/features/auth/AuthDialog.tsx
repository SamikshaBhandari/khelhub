import { type FormEvent, useEffect, useState } from 'react';
import { FiArrowLeft } from 'react-icons/fi';
import { apiRequest } from '../../api';
import type { User } from '../../api';

type AuthDialogProps = {
  initialMode: 'login' | 'register';
  initialNotice?: string;
  onClose: () => void;
  onLoggedIn: (token: string, user: User) => void;
};

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';
type AccountType = 'player' | 'owner';

export function AuthDialog({ initialMode, initialNotice = '', onClose, onLoggedIn }: AuthDialogProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [accountType, setAccountType] = useState<AccountType>('player');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [confirmedDetails, setConfirmedDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(initialNotice);

  const clearMessages = () => {
    setError('');
    setSuccess('');
  };

  useEffect(() => {
    if (resendCooldown === 0) return;
    const timer = window.setTimeout(
      () => setResendCooldown((remaining) => Math.max(remaining - 1, 0)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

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
      setResendCooldown(60);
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
      setPassword('');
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

  const handleResendVerification = async () => {
    clearMessages();
    setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setSuccess(result.message);
      setResendCooldown(60);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not resend the verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPasswordReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>('/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setMode('reset');
      setSuccess(result.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not request a password reset.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPasswordReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearMessages();
    if (resetPassword !== confirmResetPassword) {
      setError('Your passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>('/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ email, code: otp, newPassword: resetPassword }),
      });
      setMode('login');
      setPassword('');
      setResetPassword('');
      setConfirmResetPassword('');
      setOtp('');
      setSuccess(result.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'We could not reset your password.');
    } finally {
      setBusy(false);
    }
  };

  const changeMode = (nextMode: AuthMode) => {
    clearMessages();
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    setResetPassword('');
    setConfirmResetPassword('');
    setOtp('');
  };

  const eyebrow = mode === 'verify' || mode === 'reset'
    ? 'ONE LAST STEP'
    : mode === 'register'
      ? 'JOIN YOUR LOCAL GAME'
      : mode === 'forgot'
        ? 'ACCOUNT RECOVERY'
        : 'GOOD TO SEE YOU AGAIN';
  const title = mode === 'register'
    ? 'Create your account'
    : mode === 'verify'
      ? 'Verify your email'
      : mode === 'forgot'
        ? 'Forgot your password?'
        : mode === 'reset'
          ? 'Choose a new password'
          : 'Welcome back';
  const subtitle = mode === 'register'
    ? 'Choose Player or Venue Owner. Admin accounts are set up separately; venue owners need approval.'
    : mode === 'verify'
      ? `Enter the 6-digit code sent to ${email}.`
      : mode === 'forgot'
        ? 'Enter the email address on your account and we will send a reset code.'
        : mode === 'reset'
          ? `Enter the reset code sent to ${email} and choose a new password.`
          : 'Sign in to continue to your KhelHub account.';

  return (
    <main className="standalone-page auth-page">
      <section className={`login-modal auth-modal auth-page-card auth-${mode}`} aria-labelledby="auth-title">
        <button type="button" className="auth-back" onClick={onClose}>
          <FiArrowLeft aria-hidden="true" /> Back to Home page
        </button>
        <div className="auth-heading">
          <div className="brand auth-brand" aria-label="KhelHub">
            <span className="brand-mark">K</span>
            <span>Khel<span>Hub</span></span>
          </div>
          <p className="eyebrow">{eyebrow}</p>
          <h2 id="auth-title">{title}</h2>
          <p className="login-subtitle">{subtitle}</p>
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
                <span className="role-icon role-icon-player" aria-hidden="true" />
                <span className="role-copy"><strong>Player</strong><small>Book futsal grounds</small></span>
              </button>
              <button
                type="button"
                className={`role-option ${accountType === 'owner' ? 'selected' : ''}`}
                aria-pressed={accountType === 'owner'}
                onClick={() => setAccountType('owner')}
              >
                <span className="role-icon role-icon-building" aria-hidden="true" />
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
            <button
              type="button"
              className="text-button resend-code-button"
              disabled={busy || resendCooldown > 0}
              onClick={() => void handleResendVerification()}
            >
              {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend verification code'}
            </button>
            <p className="login-hint">Check your inbox and spam folder. Your account is saved after registration.</p>
          </form>
        )}

        {mode === 'forgot' && (
          <form className="login-form" onSubmit={(event) => void handleRequestPasswordReset(event)}>
            <label>
              Email
              <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <button className="button button-primary login-submit" disabled={busy}>
              {busy ? 'Sending code…' : 'Send reset code'}
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form className="login-form" onSubmit={(event) => void handleConfirmPasswordReset(event)}>
            <label>
              Reset code
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                pattern="[0-9]{6}"
                required
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, ''))}
              />
            </label>
            <label>
              New password
              <input type="password" autoComplete="new-password" minLength={6} required value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} />
            </label>
            <label>
              Confirm new password
              <input type="password" autoComplete="new-password" minLength={6} required value={confirmResetPassword} onChange={(event) => setConfirmResetPassword(event.target.value)} />
            </label>
            <button className="button button-primary login-submit" disabled={busy || otp.length !== 6}>
              {busy ? 'Resetting password…' : 'Reset password'}
            </button>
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
            <button type="button" className="text-button forgot-password-button" onClick={() => changeMode('forgot')}>
              Forgot password?
            </button>
            <button type="button" className="text-button forgot-password-button" onClick={() => changeMode('verify')}>
              Need to verify your email?
            </button>
          </form>
        )}

        {mode === 'login' || mode === 'register' ? (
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
        ) : mode === 'verify' || mode === 'reset' ? (
          <div className="auth-switch">
            Wrong email? <button type="button" className="text-button" onClick={() => changeMode(mode === 'verify' ? 'register' : 'forgot')}>Go back</button>
          </div>
        ) : (
          <div className="auth-switch">
            Remember your password? <button type="button" className="text-button" onClick={() => changeMode('login')}>Sign in</button>
          </div>
        )}
      </section>
    </main>
  );
}