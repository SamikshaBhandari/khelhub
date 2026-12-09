import { Response } from 'express';
import pool from '../config/db.js';
import { AuthRequest } from '../middleware/authMiddleware.js';

// Get logged-in user's profile
export const getProfile = async (req: AuthRequest, res: Response): Promise<any> => {
    try {
        const userId = req.user?.id;

        const result = await pool.query(
            'SELECT id, name, email, phone, address, role, is_verified, created_at FROM users WHERE id = $1',
            [userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found!' });
        }

        return res.status(200).json({ user: result.rows[0] });
    } catch (err) {
        console.error('Get Profile Error:', err);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

// Update logged-in user's profile
export const updateProfile = async (req: AuthRequest, res: Response): Promise<any> => {
    try {
        const userId = req.user?.id;
        if (
            typeof req.body !== 'object' ||
            req.body === null ||
            Array.isArray(req.body)
        ) {
            return res.status(400).json({ error: 'A JSON object with profile fields is required.' });
        }
        const { name, phone, address } = req.body;
        const hasName = Object.prototype.hasOwnProperty.call(req.body, 'name');
        const hasPhone = Object.prototype.hasOwnProperty.call(req.body, 'phone');
        const hasAddress = Object.prototype.hasOwnProperty.call(req.body, 'address');

        if (!hasName && !hasPhone && !hasAddress) {
            return res.status(400).json({ error: 'Provide at least one profile field to update.' });
        }
        if (
            (hasName && (typeof name !== 'string' || !name.trim())) ||
            (hasPhone && phone !== null && typeof phone !== 'string') ||
            (hasAddress && address !== null && typeof address !== 'string')
        ) {
            return res.status(400).json({ error: 'Provide a non-empty name and valid phone or address values.' });
        }

        const result = await pool.query(
            `UPDATE users 
             SET name = CASE WHEN $1::boolean THEN $2::text ELSE name END,
                 phone = CASE WHEN $3::boolean THEN NULLIF(BTRIM($4::text), '') ELSE phone END,
                 address = CASE WHEN $5::boolean THEN NULLIF(BTRIM($6::text), '') ELSE address END
             WHERE id = $7
             RETURNING id, name, email, phone, address, role, is_verified`,
            [
                hasName,
                hasName ? name.trim() : null,
                hasPhone,
                hasPhone ? phone : null,
                hasAddress,
                hasAddress ? address : null,
                userId,
            ]
        );

        return res.status(200).json({
            message: 'Profile updated successfully!',
            user: result.rows[0],
        });
    } catch (err) {
        console.error('Update Profile Error:', err);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

// Delete logged-in user's account
export const deleteProfile = async (req: AuthRequest, res: Response): Promise<any> => {
    if (req.user?.role === 'admin') {
        return res.status(409).json({
            error: 'The administrator account cannot be deleted from the account profile.',
        });
    }

    let client;
    try {
        const userId = req.user?.id;
        if (!userId) {
            return res.status(401).json({ error: 'Authentication required.' });
        }

        client = await pool.connect();
        await client.query('BEGIN');
        await client.query('DELETE FROM public.auth_sessions WHERE user_id = $1', [userId]);
        const result = await client.query(
            `DELETE FROM users u
             WHERE u.id = $1
               AND u.role <> 'admin'
               AND NOT EXISTS (SELECT 1 FROM grounds g WHERE g.owner_id = u.id)
               AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.user_id = u.id)
             RETURNING u.id`,
            [userId]
        );

        if (result.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(409).json({
                error: 'Accounts with ground or booking history cannot be deleted. Contact support if you need help with your account.',
            });
        }

        await client.query('COMMIT');
        return res.status(200).json({
            message: 'Account deleted successfully.',
        });
    } catch (err) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Delete Profile Rollback Error:', rollbackError);
            }
        }
        console.error('Delete Profile Error:', err);
        return res.status(500).json({ error: 'Internal Server Error' });
    } finally {
        client?.release();
    }
};