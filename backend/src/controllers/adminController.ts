import { Response } from 'express';
import pool from '../config/db.js';
import { AuthRequest } from '../middleware/authMiddleware.js';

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
        return res.status(200).json({ message: 'Booking cancelled.', booking: result.rows[0] });
    } catch (error) {
        console.error('Admin Cancel Booking Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};
