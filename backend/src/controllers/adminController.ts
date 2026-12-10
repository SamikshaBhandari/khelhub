import { Response } from 'express';
import pool from '../config/db.js';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { notifyPlayerOfBookingDecision } from '../utils/bookingNotifications.js';

const isValidId = (value: string | string[]): number | null => {
    if (typeof value !== 'string') return null;
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
};

export const getUsers = async (_req: AuthRequest, res: Response): Promise<any> => {
    try {
        const result = await pool.query(
            `SELECT id, name, email, phone, address, role, is_verified, created_at
             FROM users
             ORDER BY created_at DESC, id DESC`
        );
        return res.status(200).json({ users: result.rows });
    } catch (error) {
        console.error('Admin Get Users Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const updateUser = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = isValidId(req.params.id);
    if (!userId) {
        return res.status(400).json({ error: 'Invalid user ID.' });
    }
    if (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body)) {
        return res.status(400).json({ error: 'A JSON object with user fields is required.' });
    }

    const fields: Array<{ column: 'name' | 'phone' | 'address'; value: string | null }> = [];
    if (Object.prototype.hasOwnProperty.call(req.body, 'name')) {
        if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
            return res.status(400).json({ error: 'Name must be a non-empty string.' });
        }
        fields.push({ column: 'name', value: req.body.name.trim() });
    }
    for (const column of ['phone', 'address'] as const) {
        if (!Object.prototype.hasOwnProperty.call(req.body, column)) continue;
        const value = req.body[column];
        if (value !== null && typeof value !== 'string') {
            return res.status(400).json({ error: `${column} must be a string or null.` });
        }
        fields.push({ column, value });
    }
    if (fields.length === 0) {
        return res.status(400).json({ error: 'Provide name, phone, or address to update.' });
    }

    try {
        const values: Array<string | null | number> = fields.map((field) => field.value);
        const setClauses = fields.map((field, index) => `${field.column} = $${index + 1}`);
        values.push(userId);
        const result = await pool.query(
            `UPDATE users
             SET ${setClauses.join(', ')}
             WHERE id = $${values.length}
               AND role <> 'admin'
             RETURNING id, name, email, phone, address, role, is_verified, created_at`,
            values
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found or administrator accounts cannot be edited here.' });
        }
        return res.status(200).json({ message: 'User details updated.', user: result.rows[0] });
    } catch (error) {
        console.error('Admin Update User Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const deleteUser = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = isValidId(req.params.id);
    if (!userId) {
        return res.status(400).json({ error: 'Invalid user ID.' });
    }

    let client;
    try {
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
                error: 'This account cannot be deleted. Administrator accounts and accounts with ground or booking history are protected.',
            });
        }
        await client.query('COMMIT');
        return res.status(200).json({ message: 'User account deleted.' });
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Admin Delete User Rollback Error:', rollbackError);
            }
        }
        console.error('Admin Delete User Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    } finally {
        client?.release();
    }
};

export const getGrounds = async (_req: AuthRequest, res: Response): Promise<any> => {
    try {
        const result = await pool.query(
            `SELECT g.*, u.name AS owner_name, u.email AS owner_email
             FROM grounds g
             JOIN users u ON u.id = g.owner_id
             ORDER BY g.created_at DESC, g.id DESC`
        );
        return res.status(200).json({ grounds: result.rows });
    } catch (error) {
        console.error('Admin Get Grounds Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const updateGroundAvailability = async (req: AuthRequest, res: Response): Promise<any> => {
    const groundId = isValidId(req.params.id);
    const { isAvailable } = req.body ?? {};
    if (!groundId) {
        return res.status(400).json({ error: 'Invalid ground ID.' });
    }
    if (typeof isAvailable !== 'boolean') {
        return res.status(400).json({ error: 'isAvailable must be a boolean.' });
    }

    try {
        const result = await pool.query(
            `UPDATE grounds
             SET is_available = $1
             WHERE id = $2
             RETURNING id, name, is_available`,
            [isAvailable, groundId]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Ground not found.' });
        }
        return res.status(200).json({
            message: isAvailable ? 'Ground is now listed.' : 'Ground is now hidden from public search.',
            ground: result.rows[0],
        });
    } catch (error) {
        console.error('Admin Update Ground Availability Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const getBookings = async (_req: AuthRequest, res: Response): Promise<any> => {
    try {
        const result = await pool.query(
            `SELECT b.id, b.user_id, u.name AS player_name, u.email AS player_email,
                    b.ground_id, g.name AS ground_name, g.owner_id, owner.name AS owner_name,
                    b.booking_date::text AS booking_date, b.start_time, b.end_time,
                    b.booking_status, b.payment_method, b.payment_status,
                    b.price_at_booking, b.created_at,
                    (
                        b.booking_status IN ('pending', 'confirmed')
                        AND b.payment_status <> 'paid'
                        AND (
                            b.booking_date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                            OR (
                                b.booking_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                                AND b.start_time > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::time
                            )
                        )
                    ) AS can_cancel
             FROM bookings b
             JOIN users u ON u.id = b.user_id
             JOIN grounds g ON g.id = b.ground_id
             JOIN users owner ON owner.id = g.owner_id
             ORDER BY b.booking_date DESC, b.start_time DESC, b.id DESC`
        );
        return res.status(200).json({ bookings: result.rows });
    } catch (error) {
        console.error('Admin Get Bookings Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const getReviews = async (_req: AuthRequest, res: Response): Promise<any> => {
    try {
        const result = await pool.query(
            `SELECT r.id, r.rating, r.comment, r.is_hidden, r.created_at,
                    b.booking_date::text AS booking_date,
                    u.name AS player_name, u.email AS player_email,
                    g.name AS ground_name
             FROM public.reviews r
             JOIN public.bookings b ON b.id = r.booking_id
             JOIN public.users u ON u.id = b.user_id
             JOIN public.grounds g ON g.id = b.ground_id
             ORDER BY r.created_at DESC, r.id DESC`
        );
        return res.status(200).json({ reviews: result.rows });
    } catch (error) {
        console.error('Admin Get Reviews Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const updateReviewVisibility = async (req: AuthRequest, res: Response): Promise<any> => {
    const reviewId = isValidId(req.params.id);
    const { isHidden } = req.body ?? {};
    if (!reviewId) {
        return res.status(400).json({ error: 'Invalid review ID.' });
    }
    if (typeof isHidden !== 'boolean') {
        return res.status(400).json({ error: 'isHidden must be a boolean.' });
    }

    try {
        const result = await pool.query(
            `UPDATE public.reviews
             SET is_hidden = $1
             WHERE id = $2
             RETURNING id, is_hidden`,
            [isHidden, reviewId]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Review not found.' });
        }
        return res.status(200).json({
            message: isHidden ? 'Review hidden from public ground pages.' : 'Review is public again.',
            review: result.rows[0],
        });
    } catch (error) {
        console.error('Admin Update Review Visibility Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const cancelBookingAsAdmin = async (req: AuthRequest, res: Response): Promise<any> => {
    const bookingId = isValidId(req.params.id);
    if (!bookingId) {
        return res.status(400).json({ error: 'Invalid booking ID.' });
    }

    try {
        const result = await pool.query(
            `UPDATE bookings
             SET booking_status = 'cancelled'
             WHERE id = $1
               AND booking_status IN ('pending', 'confirmed')
               AND payment_status <> 'paid'
               AND (
                    booking_date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                    OR (
                        booking_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                        AND start_time > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::time
                    )
               )
             RETURNING id, booking_status`,
            [bookingId]
        );
        if (result.rows.length === 0) {
            return res.status(409).json({
                error: 'Booking not found, already cancelled, or paid bookings cannot be cancelled by this action.',
            });
        }
        const notified = await notifyPlayerOfBookingDecision(bookingId, 'cancelled');
        return res.status(200).json({
            message: notified
                ? 'Booking cancelled and the player was notified by email.'
                : 'Booking cancelled, but the player notification email could not be sent.',
            booking: result.rows[0],
        });
    } catch (error) {
        console.error('Admin Cancel Booking Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};
