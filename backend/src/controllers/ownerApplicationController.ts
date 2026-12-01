import { Response } from 'express';
import pool from '../config/db.js';
import { AuthRequest } from '../middleware/authMiddleware.js';

export const requestOwnerRole = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = req.user?.id;
    if (!userId) {
        return res.status(401).json({ error: 'Authentication required.' });
    }

    try {
        const result = await pool.query(
            `UPDATE users
             SET role = 'owner_pending'
             WHERE id = $1 AND role = 'user'
             RETURNING id, name, email, role`,
            [userId]
        );
        if (result.rows.length === 0) {
            return res.status(409).json({
                error: 'Only regular user accounts can submit an owner request.',
            });
        }

        return res.status(200).json({
            message: 'Owner access request submitted for admin review.',
            user: result.rows[0],
        });
    } catch (error) {
        console.error('Request Owner Role Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const getOwnerRequests = async (_req: AuthRequest, res: Response): Promise<any> => {
    try {
        const result = await pool.query(
            `SELECT id, name, email, phone, address, created_at
             FROM users
             WHERE role = 'owner_pending'
             ORDER BY created_at ASC`
        );
        return res.status(200).json({ requests: result.rows });
    } catch (error) {
        console.error('Get Owner Requests Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const reviewOwnerRequest = async (req: AuthRequest, res: Response): Promise<any> => {
    try {
        const userId = Number(req.params.id);
        const { decision } = req.body;

        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({ error: 'Invalid user ID.' });
        }
        if (decision !== 'approve' && decision !== 'reject') {
            return res.status(400).json({ error: 'decision must be approve or reject.' });
        }

        const nextRole = decision === 'approve' ? 'owner' : 'user';
        const result = await pool.query(
            `UPDATE users
             SET role = $1
             WHERE id = $2 AND role = 'owner_pending'
             RETURNING id, name, email, role`,
            [nextRole, userId]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Pending owner request not found.' });
        }

        return res.status(200).json({
            message: decision === 'approve'
                ? 'Owner request approved.'
                : 'Owner request rejected.',
            user: result.rows[0],
        });
    } catch (error) {
        console.error('Review Owner Request Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};
