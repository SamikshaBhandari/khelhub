import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import pool from '../config/db.js';
import { sendEmail } from '../utils/sendEmail.js';
import { AuthRequest } from '../middleware/authMiddleware.js';

const refreshCookieName = 'khelhub_refresh';
const accessTokenLifetime = '15m';
const refreshSessionLifetimeMs = 400 * 24 * 60 * 60 * 1000;

type SessionUser = {
    id: number;
    name: string;
    email: string;
    role: string;
};

const refreshCookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' as const : 'lax' as const,
    path: '/api/auth',
};

const hashRefreshToken = (token: string): string =>
    createHash('sha256').update(token).digest('hex');

const getRefreshToken = (req: Request): string | null => {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) return null;

    const cookie = cookieHeader.split(';').map((part) => part.trim())
        .find((part) => part.startsWith(`${refreshCookieName}=`));
    if (!cookie) return null;
    return cookie.slice(refreshCookieName.length + 1) || null;
};

const isTrustedFrontendOrigin = (req: Request): boolean => {
    const origin = req.headers.origin;
    if (!origin) return true;
    const allowedOrigins = (process.env.FRONTEND_URL ?? 'http://localhost:5173')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
    return allowedOrigins.includes(origin);
};

const clearRefreshCookie = (res: Response): void => {
    res.clearCookie(refreshCookieName, refreshCookieOptions);
};

const getJwtSecret = (res: Response): string | null => {
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
        console.error('JWT_SECRET is not configured.');
        res.status(500).json({ error: 'Authentication is not configured.' });
        return null;
    }
    return jwtSecret;
};

const createAccessToken = (user: SessionUser, sessionId: number, jwtSecret: string): string =>
    jwt.sign(
        { id: user.id, email: user.email, role: user.role, sid: sessionId },
        jwtSecret,
        { expiresIn: accessTokenLifetime }
    );

const createAuthSession = async (
    user: SessionUser,
    jwtSecret: string
): Promise<{ token: string; refreshToken: string }> => {
    const refreshToken = randomBytes(48).toString('hex');
    const expiresAt = new Date(Date.now() + refreshSessionLifetimeMs);
    const result = await pool.query(
        `INSERT INTO public.auth_sessions (user_id, refresh_token_hash, expires_at)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [user.id, hashRefreshToken(refreshToken), expiresAt]
    );
    const sessionId = Number(result.rows[0].id);
    return {
        token: createAccessToken(user, sessionId, jwtSecret),
        refreshToken,
    };
};

export const register = async (req: Request, res: Response): Promise<any> => {
    try {
        const { name, email, password, phone, address } = req.body;
        const accountType = req.body?.accountType ?? 'player';

        if (accountType !== 'player' && accountType !== 'owner') {
            return res.status(400).json({ error: 'accountType must be player or owner.' });
        }

        if (typeof name !== 'string' || !name.trim()) {
            return res.status(400).json({ error: 'Name is required.' });
        }
        if (
            typeof email !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
        ) {
            return res.status(400).json({ error: 'A valid email address is required.' });
        }
        if (
            typeof password !== 'string' ||
            password.length < 6 ||
            Buffer.byteLength(password, 'utf8') > 72
        ) {
            return res.status(400).json({
                error: 'Password must be at least 6 characters and no more than 72 UTF-8 bytes.',
            });
        }
        if (phone !== undefined && phone !== null && typeof phone !== 'string') {
            return res.status(400).json({ error: 'Phone must be a string or null.' });
        }
        if (address !== undefined && address !== null && typeof address !== 'string') {
            return res.status(400).json({ error: 'Address must be a string or null.' });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const normalizedName = name.trim();
        const userExists = await pool.query(
            'SELECT 1 FROM users WHERE LOWER(email) = $1',
            [normalizedEmail]
        );
        if (userExists.rows.length > 0) {
            return res.status(400).json({ error: 'This email is already registered!' });
        }

        const otp = randomInt(100000, 1000000).toString();

        const hashedPassword = await bcrypt.hash(password, 10);
        const role = accountType === 'owner' ? 'owner_pending' : 'user';
        const newUser = await pool.query(
            `INSERT INTO users (
                name, email, password, phone, address, role, is_verified,
                verification_token, verification_expires_at, verification_sent_at
             )
             VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8,
                CURRENT_TIMESTAMP + INTERVAL '15 minutes', CURRENT_TIMESTAMP
             )
             RETURNING id, name, email, phone, address, role, is_verified, created_at`,
            [
                normalizedName,
                normalizedEmail,
                hashedPassword,
                phone || null,
                address || null,
                role,
                false,
                otp,
            ]
        );

        // Send OTP verification email
        await sendEmail(
            normalizedEmail,
            'KhelHub Email Verification OTP',
            `Hello ${normalizedName},\n\nYour OTP for KhelHub account verification is: ${otp}\n\nPlease verify your account to login.`
        );

        return res.status(201).json({
            message: accountType === 'owner'
                ? 'Venue owner registration received. Please verify your email; an administrator must approve your account before you can manage grounds.'
                : 'Player registered successfully! Please check your email for the verification OTP.',
            user: newUser.rows[0],
        });
    } catch (err: unknown) {
        if (err instanceof Error && 'code' in err && err.code === '23505') {
            return res.status(409).json({ error: 'This email is already registered!' });
        }
        console.error('Registration Error:', err);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const verifyEmail = async (req: Request, res: Response): Promise<any> => {
    try {
        const { email, otp } = req.body;

        if (
            typeof email !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
            typeof otp !== 'string' ||
            !/^\d{6}$/.test(otp)
        ) {
            return res.status(400).json({ error: 'A valid email and 6-digit OTP are required.' });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const userResult = await pool.query(
            'SELECT * FROM users WHERE LOWER(email) = $1',
            [normalizedEmail]
        );
        if (userResult.rows.length === 0) {
            return res.status(404).json({ error: 'User not found!' });
        }

        const user = userResult.rows[0];

        if (user.is_verified) {
            return res.status(400).json({ error: 'Email is already verified!' });
        }

        if (user.verification_token !== otp) {
            return res.status(400).json({ error: 'Invalid OTP code!' });
        }
        if (
            !user.verification_expires_at ||
            new Date(user.verification_expires_at).getTime() <= Date.now()
        ) {
            return res.status(400).json({ error: 'This code has expired. Request a new verification code.' });
        }

        // Update user as verified and clear verification token
        await pool.query(
            `UPDATE users
             SET is_verified = TRUE,
                 verification_token = NULL,
                 verification_expires_at = NULL,
                 verification_sent_at = NULL
             WHERE email = $1`,
            [user.email]
        );

        return res.status(200).json({ message: 'Email verified successfully! You can now log in.' });
    } catch (err) {
        console.error('Verification Error:', err);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const login = async (req: Request, res: Response): Promise<any> => {
    try {
        const { email, password } = req.body;

        if (
            typeof email !== 'string' ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
            typeof password !== 'string' ||
            !password
        ) {
            return res.status(400).json({ error: 'A valid email and password are required.' });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const userResult = await pool.query(
            'SELECT * FROM users WHERE LOWER(email) = $1',
            [normalizedEmail]
        );
        if (userResult.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid email or password!' });
        }

        const user = userResult.rows[0];

        // Check if email is verified before logging in
        if (!user.is_verified) {
            return res.status(403).json({ error: 'Please verify your email before logging in!' });
        }

        const isPasswordValid = await bcrypt.compare(password, user.password);
        if (!isPasswordValid) {
            return res.status(401).json({ error: 'Invalid email or password!' });
        }

        const jwtSecret = getJwtSecret(res);
        if (!jwtSecret) return;

        const sessionUser: SessionUser = {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
        };
        const session = await createAuthSession(sessionUser, jwtSecret);
        res.cookie(refreshCookieName, session.refreshToken, {
            ...refreshCookieOptions,
            maxAge: refreshSessionLifetimeMs,
        });

        // Send login alert email
        try {
            await sendEmail(
                user.email,
                'Login Alert - KhelHub',
                `Hello ${user.name},\n\nA new login to your KhelHub account was detected.`
            );
        } catch (emailError) {
            console.error('Login alert email failed:', emailError);
        }

        return res.status(200).json({
            message: 'Login successful!',
            token: session.token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                address: user.address,
                role: user.role,
                is_verified: user.is_verified,
                created_at: user.created_at,
            },
        });
    } catch (err) {
        console.error('Login Error:', err);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const refreshSession = async (req: Request, res: Response): Promise<any> => {
    if (!isTrustedFrontendOrigin(req)) {
        return res.status(403).json({ error: 'This origin cannot refresh your session.' });
    }

    const refreshToken = getRefreshToken(req);
    const jwtSecret = getJwtSecret(res);
    if (!jwtSecret) return;

    if (!refreshToken) {
        const authorization = req.headers.authorization;
        if (!authorization?.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'Session expired. Please sign in again.' });
        }

        try {
            const decoded = jwt.verify(authorization.slice('Bearer '.length).trim(), jwtSecret);
            if (
                typeof decoded !== 'object' ||
                decoded === null ||
                'sid' in decoded ||
                typeof decoded.id !== 'number' ||
                typeof decoded.email !== 'string'
            ) {
                return res.status(401).json({ error: 'Session expired. Please sign in again.' });
            }

            const existingUser = await pool.query(
                `SELECT id, name, email, role
                 FROM public.users
                 WHERE id = $1
                   AND LOWER(email) = LOWER($2)
                   AND is_verified = TRUE`,
                [decoded.id, decoded.email]
            );
            if (existingUser.rows.length === 0) {
                return res.status(401).json({ error: 'Session expired. Please sign in again.' });
            }

            const user: SessionUser = existingUser.rows[0];
            const session = await createAuthSession(user, jwtSecret);
            res.cookie(refreshCookieName, session.refreshToken, {
                ...refreshCookieOptions,
                maxAge: refreshSessionLifetimeMs,
            });
            return res.status(200).json({ token: session.token, user });
        } catch (error) {
            if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
                clearRefreshCookie(res);
                return res.status(401).json({ error: 'Session expired. Please sign in again.' });
            }
            console.error('Legacy Session Upgrade Error:', error);
            return res.status(500).json({ error: 'We could not renew your session. Please try again.' });
        }
    }

    let client;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        const result = await client.query(
            `SELECT s.id AS session_id, u.id, u.name, u.email, u.role
             FROM public.auth_sessions s
             JOIN public.users u ON u.id = s.user_id
             WHERE s.refresh_token_hash = $1
               AND s.expires_at > CURRENT_TIMESTAMP
               AND u.is_verified = TRUE
             FOR UPDATE OF s`,
            [hashRefreshToken(refreshToken)]
        );
        if (result.rows.length === 0) {
            await client.query(
                'DELETE FROM public.auth_sessions WHERE refresh_token_hash = $1',
                [hashRefreshToken(refreshToken)]
            );
            await client.query('COMMIT');
            clearRefreshCookie(res);
            return res.status(401).json({ error: 'Session expired. Please sign in again.' });
        }

        const row = result.rows[0];
        const user: SessionUser = {
            id: row.id,
            name: row.name,
            email: row.email,
            role: row.role,
        };
        await client.query(
            `UPDATE public.auth_sessions
             SET expires_at = CURRENT_TIMESTAMP + INTERVAL '400 days'
             WHERE id = $1`,
            [row.session_id]
        );
        await client.query('COMMIT');

        res.cookie(refreshCookieName, refreshToken, {
            ...refreshCookieOptions,
            maxAge: refreshSessionLifetimeMs,
        });
        return res.status(200).json({
            token: createAccessToken(user, Number(row.session_id), jwtSecret),
            user,
        });
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Refresh Session Rollback Error:', rollbackError);
            }
        }
        console.error('Refresh Session Error:', error);
        return res.status(500).json({ error: 'We could not renew your session. Please try again.' });
    } finally {
        client?.release();
    }
};

export const logout = async (req: Request, res: Response): Promise<any> => {
    if (!isTrustedFrontendOrigin(req)) {
        return res.status(403).json({ error: 'This origin cannot sign out your session.' });
    }

    clearRefreshCookie(res);
    const refreshToken = getRefreshToken(req);
    if (!refreshToken) {
        return res.status(200).json({ message: 'Signed out successfully.' });
    }

    try {
        await pool.query(
            'DELETE FROM public.auth_sessions WHERE refresh_token_hash = $1',
            [hashRefreshToken(refreshToken)]
        );
        return res.status(200).json({ message: 'Signed out successfully.' });
    } catch (error) {
        console.error('Logout Error:', error);
        return res.status(500).json({ error: 'The session could not be revoked on the server.' });
    }
};

export const changePassword = async (req: AuthRequest, res: Response): Promise<any> => {
    try {
        const userId = req.user?.id;
        const { currentPassword, newPassword } = req.body;

        if (!userId) {
            return res.status(401).json({ error: 'Authentication required.' });
        }
        if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
            return res.status(400).json({ error: 'Current password and new password are required.' });
        }
        if (newPassword.length < 6) {
            return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
        }
        if (currentPassword === newPassword) {
            return res.status(400).json({ error: 'New password must be different from the current password.' });
        }
        if (Buffer.byteLength(newPassword, 'utf8') > 72) {
            return res.status(400).json({ error: 'New password must be 72 characters or fewer.' });
        }

        const userResult = await pool.query(
            'SELECT password FROM users WHERE id = $1',
            [userId]
        );
        if (userResult.rows.length === 0) {
            return res.status(404).json({ error: 'User not found.' });
        }

        const isCurrentPasswordValid = await bcrypt.compare(
            currentPassword,
            userResult.rows[0].password
        );
        if (!isCurrentPasswordValid) {
            return res.status(400).json({ error: 'Current password is incorrect.' });
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);
        await pool.query(
            `WITH changed_user AS (
                UPDATE users
                SET password = $1,
                    password_reset_token = NULL,
                    password_reset_expires_at = NULL,
                    password_reset_sent_at = NULL,
                    password_reset_attempts = 0
                WHERE id = $2
                RETURNING id
             )
             DELETE FROM public.auth_sessions
             WHERE user_id IN (SELECT id FROM changed_user)
               AND ($3::bigint IS NULL OR id <> $3::bigint)`,
            [hashedPassword, userId, req.user?.sid ?? null]
        );

        return res.status(200).json({ message: 'Password changed successfully. Other active sessions have been signed out.' });
    } catch (error) {
        console.error('Change Password Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const resendVerificationCode = async (req: Request, res: Response): Promise<any> => {
    const genericMessage = 'If the account is unverified and eligible, a new verification code will be sent.';
    const { email } = req.body ?? {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        return res.status(400).json({ error: 'A valid email address is required.' });
    }

    try {
        const code = randomInt(100000, 1000000).toString();
        const result = await pool.query(
            `UPDATE users
             SET verification_token = $1,
                 verification_expires_at = CURRENT_TIMESTAMP + INTERVAL '15 minutes',
                 verification_sent_at = CURRENT_TIMESTAMP
             WHERE LOWER(email) = $2
               AND is_verified = FALSE
               AND (
                    verification_sent_at IS NULL
                    OR verification_sent_at < CURRENT_TIMESTAMP - INTERVAL '60 seconds'
               )
             RETURNING email, name`,
            [code, email.trim().toLowerCase()]
        );
        if (result.rows.length > 0) {
            const user = result.rows[0];
            await sendEmail(
                user.email,
                'KhelHub Email Verification OTP',
                `Hello ${user.name},\n\nYour new OTP for KhelHub account verification is: ${code}\n\nThis code expires in 15 minutes.`
            );
        }
        return res.status(200).json({ message: genericMessage });
    } catch (error) {
        console.error('Resend Verification Code Error:', error);
        return res.status(500).json({ error: 'We could not send a verification code. Please try again later.' });
    }
};

export const requestPasswordReset = async (req: Request, res: Response): Promise<any> => {
    const genericMessage = 'If an account exists for this email, a password reset code will be sent.';
    const { email } = req.body ?? {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        return res.status(400).json({ error: 'A valid email address is required.' });
    }

    try {
        const normalizedEmail = email.trim().toLowerCase();
        const code = randomInt(100000, 1000000).toString();
        const hashedCode = await bcrypt.hash(code, 10);
        const result = await pool.query(
            `UPDATE users
             SET password_reset_token = $1,
                 password_reset_expires_at = CURRENT_TIMESTAMP + INTERVAL '15 minutes',
                 password_reset_sent_at = CURRENT_TIMESTAMP,
                 password_reset_attempts = 0
             WHERE LOWER(email) = $2
               AND is_verified = TRUE
               AND (
                    password_reset_sent_at IS NULL
                    OR password_reset_sent_at < CURRENT_TIMESTAMP - INTERVAL '60 seconds'
               )
             RETURNING email, name`,
            [hashedCode, normalizedEmail]
        );
        if (result.rows.length > 0) {
            const user = result.rows[0];
            await sendEmail(
                user.email,
                'KhelHub Password Reset Code',
                `Hello ${user.name},\n\nYour password reset code is: ${code}\n\nThis code expires in 15 minutes. If you did not request this, you can ignore this email.`
            );
        }
        return res.status(200).json({ message: genericMessage });
    } catch (error) {
        console.error('Request Password Reset Error:', error);
        return res.status(500).json({ error: 'We could not send a password reset code. Please try again later.' });
    }
};

export const confirmPasswordReset = async (req: Request, res: Response): Promise<any> => {
    const { email, code, newPassword } = req.body ?? {};
    if (
        typeof email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        typeof code !== 'string' ||
        !/^\d{6}$/.test(code) ||
        typeof newPassword !== 'string' ||
        newPassword.length < 6 ||
        Buffer.byteLength(newPassword, 'utf8') > 72
    ) {
        return res.status(400).json({
            error: 'Provide a valid email, 6-digit reset code, and a password between 6 and 72 UTF-8 bytes.',
        });
    }

    try {
        const result = await pool.query(
            `SELECT id, password_reset_token
             FROM users
             WHERE LOWER(email) = $1
               AND password_reset_token IS NOT NULL
               AND password_reset_expires_at > CURRENT_TIMESTAMP
               AND password_reset_attempts < 5`,
            [email.trim().toLowerCase()]
        );
        if (result.rows.length === 0) {
            return res.status(400).json({ error: 'The reset code is invalid or expired. Request a new code.' });
        }

        const user = result.rows[0];
        const isCodeValid = await bcrypt.compare(code, user.password_reset_token);
        if (!isCodeValid) {
            await pool.query(
                `UPDATE users
                 SET password_reset_attempts = password_reset_attempts + 1
                 WHERE id = $1 AND password_reset_attempts < 5`,
                [user.id]
            );
            return res.status(400).json({ error: 'The reset code is invalid or expired. Request a new code.' });
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);
        const updated = await pool.query(
            `WITH reset_user AS (
                UPDATE users
                SET password = $1,
                    password_reset_token = NULL,
                    password_reset_expires_at = NULL,
                    password_reset_sent_at = NULL,
                    password_reset_attempts = 0
                WHERE id = $2
                  AND password_reset_expires_at > CURRENT_TIMESTAMP
                  AND password_reset_attempts < 5
                RETURNING id
             ),
             revoked_sessions AS (
                DELETE FROM public.auth_sessions
                WHERE user_id IN (SELECT id FROM reset_user)
                RETURNING id
             )
             SELECT id FROM reset_user`,
            [hashedPassword, user.id]
        );
        if (updated.rows.length === 0) {
            return res.status(400).json({ error: 'The reset code is invalid or expired. Request a new code.' });
        }

        clearRefreshCookie(res);
        return res.status(200).json({ message: 'Password reset successfully. You can now sign in.' });
    } catch (error) {
        console.error('Confirm Password Reset Error:', error);
        return res.status(500).json({ error: 'We could not reset the password. Please try again later.' });
    }
};