import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes, randomInt } from 'node:crypto';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import pool from '../config/db.js';
import { sendEmail } from '../utils/sendEmail.js';
import { AuthRequest } from '../middleware/authMiddleware.js';

const googleClient = new OAuth2Client();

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

        const jwtSecret = process.env.JWT_SECRET;
        if (!jwtSecret) {
            console.error('JWT_SECRET is not configured.');
            return res.status(500).json({ error: 'Authentication is not configured.' });
        }

        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            jwtSecret,
            { expiresIn: '1d' }
        );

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

        const { password: _, verification_token: __, ...userWithoutPassword } = user;
        return res.status(200).json({
            message: 'Login successful!',
            token,
            user: userWithoutPassword,
        });
    } catch (err) {
        console.error('Login Error:', err);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const googleLogin = async (req: Request, res: Response): Promise<any> => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const { credential } = req.body ?? {};
    if (!clientId) {
        return res.status(503).json({ error: 'Google sign-in is not configured on the server.' });
    }
    if (typeof credential !== 'string' || !credential.trim()) {
        return res.status(400).json({ error: 'A Google credential is required.' });
    }

    let payload: TokenPayload | null | undefined;
    try {
        const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: clientId });
        payload = ticket.getPayload();
    } catch (error) {
        console.error('Google Credential Verification Error:', error);
        return res.status(401).json({ error: 'Google sign-in could not verify this account.' });
    }
    if (
        !payload ||
        payload.email_verified !== true ||
        typeof payload.email !== 'string' ||
        typeof payload.sub !== 'string' ||
        !payload.sub
    ) {
        return res.status(401).json({ error: 'Google could not verify this account.' });
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
        console.error('JWT_SECRET is not configured.');
        return res.status(500).json({ error: 'Authentication is not configured.' });
    }

    try {
        const email = payload.email.trim().toLowerCase();
        const existingUser = await pool.query(
            `SELECT id, name, email, role, is_verified, google_sub
             FROM users
             WHERE LOWER(email) = $1`,
            [email]
        );

        let user: {
            id: number;
            name: string;
            email: string;
            role: string;
            is_verified: boolean;
        };
        if (existingUser.rows.length > 0) {
            const existing = existingUser.rows[0];
            if (existing.google_sub && existing.google_sub !== payload.sub) {
                return res.status(409).json({ error: 'This email is already linked to a different Google account.' });
            }
            const linkedUser = await pool.query(
                `UPDATE users
                 SET google_sub = $1,
                     is_verified = TRUE,
                     verification_token = NULL,
                     verification_expires_at = NULL,
                     verification_sent_at = NULL
                 WHERE id = $2
                   AND (google_sub IS NULL OR google_sub = $1)
                 RETURNING id, name, email, role, is_verified`,
                [payload.sub, existing.id]
            );
            if (linkedUser.rows.length === 0) {
                return res.status(409).json({ error: 'This Google account could not be linked to the existing profile.' });
            }
            user = linkedUser.rows[0];
        } else {
            const name = typeof payload.name === 'string' && payload.name.trim()
                ? payload.name.trim()
                : email.split('@')[0];
            const placeholderPassword = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
            const createdUser = await pool.query(
                `INSERT INTO users (name, email, password, role, is_verified, google_sub)
                 VALUES ($1, $2, $3, 'user', TRUE, $4)
                 RETURNING id, name, email, role, is_verified`,
                [name, email, placeholderPassword, payload.sub]
            );
            user = createdUser.rows[0];
        }

        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            jwtSecret,
            { expiresIn: '1d' }
        );
        return res.status(200).json({ message: 'Google sign-in successful.', token, user });
    } catch (error: unknown) {
        if (error instanceof Error && 'code' in error && error.code === '23505') {
            return res.status(409).json({ error: 'This Google account is already linked to another profile.' });
        }
        console.error('Google Sign-in Error:', error);
        return res.status(500).json({ error: 'Google sign-in could not complete. Please try again.' });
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
            `UPDATE users
             SET password = $1,
                 password_reset_token = NULL,
                 password_reset_expires_at = NULL,
                 password_reset_sent_at = NULL,
                 password_reset_attempts = 0
             WHERE id = $2`,
            [hashedPassword, userId]
        );

        return res.status(200).json({ message: 'Password changed successfully. Please log in again.' });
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
            `UPDATE users
             SET password = $1,
                 password_reset_token = NULL,
                 password_reset_expires_at = NULL,
                 password_reset_sent_at = NULL,
                 password_reset_attempts = 0
             WHERE id = $2
               AND password_reset_expires_at > CURRENT_TIMESTAMP
               AND password_reset_attempts < 5
             RETURNING id`,
            [hashedPassword, user.id]
        );
        if (updated.rows.length === 0) {
            return res.status(400).json({ error: 'The reset code is invalid or expired. Request a new code.' });
        }

        return res.status(200).json({ message: 'Password reset successfully. You can now sign in.' });
    } catch (error) {
        console.error('Confirm Password Reset Error:', error);
        return res.status(500).json({ error: 'We could not reset the password. Please try again later.' });
    }
};