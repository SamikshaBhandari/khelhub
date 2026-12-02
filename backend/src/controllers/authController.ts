import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomInt } from 'node:crypto';
import pool from '../config/db.js';
import { sendEmail } from '../utils/sendEmail.js';
import { AuthRequest } from '../middleware/authMiddleware.js';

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
            `INSERT INTO users (name, email, password, phone, address, role, is_verified, verification_token) 
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) 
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

        // Update user as verified and clear verification token
        await pool.query(
            'UPDATE users SET is_verified = TRUE, verification_token = NULL WHERE email = $1',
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
        await sendEmail(
            user.email,
            'Login Alert - KhelHub',
            `Hello ${user.name},\n\nA new login to your KhelHub account was detected.`
        );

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
            'UPDATE users SET password = $1 WHERE id = $2',
            [hashedPassword, userId]
        );

        return res.status(200).json({ message: 'Password changed successfully. Please log in again.' });
    } catch (error) {
        console.error('Change Password Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};