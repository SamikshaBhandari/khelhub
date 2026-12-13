import { Response } from 'express';
import pool from '../config/db.js';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { isMissingReviewTable, reviewSchemaSetupMessage } from '../utils/reviewSchemaError.js';
import {
    notifyOwnerOfBookingRequest,
    notifyOwnerOfPlayerCancellation,
    notifyPlayerOfBookingDecision,
} from '../utils/bookingNotifications.js';

const isValidDate = (value: unknown): value is string => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const timeInMinutes = (value: string): number => {
    const [hours, minutes] = value.slice(0, 5).split(':').map(Number);
    return hours * 60 + minutes;
};

const getUserId = (req: AuthRequest, res: Response): number | undefined => {
    const userId = req.user?.id;
    if (!userId) {
        res.status(401).json({ error: 'Authentication required.' });
    }
    return userId;
};

export const getAvailability = async (req: AuthRequest, res: Response): Promise<any> => {
    try {
        const groundId = Number(req.query.groundId);
        const bookingDate = req.query.date;

        if (!Number.isInteger(groundId) || groundId <= 0) {
            return res.status(400).json({ error: 'A valid groundId query parameter is required.' });
        }
        if (!isValidDate(bookingDate)) {
            return res.status(400).json({ error: 'date must use YYYY-MM-DD format.' });
        }

        const groundResult = await pool.query(
            `SELECT id, opening_time, closing_time, is_available
             FROM grounds
             WHERE id = $1`,
            [groundId]
        );
        if (groundResult.rows.length === 0) {
            return res.status(404).json({ error: 'Ground not found.' });
        }

        const ground = groundResult.rows[0];
        if (ground.is_available !== true) {
            return res.status(200).json({ groundId, date: bookingDate, slots: [] });
        }

        const openingMinutes = timeInMinutes(ground.opening_time);
        const closingMinutes = timeInMinutes(ground.closing_time);
        const firstSlot = Math.ceil(openingMinutes / 60) * 60;
        const slotTimes: string[] = [];

        for (let minutes = firstSlot; minutes + 60 <= closingMinutes; minutes += 60) {
            slotTimes.push(`${String(Math.floor(minutes / 60)).padStart(2, '0')}:00`);
        }

        if (slotTimes.length === 0) {
            return res.status(200).json({ groundId, date: bookingDate, slots: [] });
        }

        const [bookedResult, dateResult] = await Promise.all([
            pool.query(
                `SELECT start_time
                 FROM bookings
                 WHERE ground_id = $1
                   AND booking_date = $2::date
                   AND booking_status IN ('pending', 'confirmed')
                   AND start_time = ANY($3::time[])`,
                [groundId, bookingDate, slotTimes]
            ),
            pool.query(
                `SELECT $1::date <
                            (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date AS is_past_date,
                        CASE WHEN $1::date =
                                  (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                             THEN (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::time
                             ELSE NULL::time
                        END AS current_time`,
                [bookingDate]
            ),
        ]);

        const bookedTimes = new Set(
            bookedResult.rows.map((row: { start_time: string }) => row.start_time.slice(0, 5))
        );
        const isPastDate = dateResult.rows[0].is_past_date;
        const currentTime = dateResult.rows[0].current_time?.slice(0, 5);
        const slots = slotTimes.map((startTime) => {
            const endHour = (Number(startTime.slice(0, 2)) + 1) % 24;
            return {
                startTime,
                endTime: `${String(endHour).padStart(2, '0')}:00`,
                available: !isPastDate &&
                    (!currentTime || startTime > currentTime) &&
                    !bookedTimes.has(startTime),
            };
        });

        return res.status(200).json({ groundId, date: bookingDate, slots });
    } catch (error) {
        console.error('Get Booking Availability Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const createBooking = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = getUserId(req, res);
    if (!userId) return;

    try {
        const groundId = Number(req.body.groundId);
        const { bookingDate, startTime } = req.body;
        const paymentMethod = req.body.paymentMethod ?? 'on_site';

        if (!Number.isInteger(groundId) || groundId <= 0) {
            return res.status(400).json({ error: 'A valid groundId is required.' });
        }
        if (!isValidDate(bookingDate)) {
            return res.status(400).json({ error: 'bookingDate must use YYYY-MM-DD format.' });
        }
        if (typeof startTime !== 'string' || !/^(?:[01]\d|2[0-3]):00$/.test(startTime)) {
            return res.status(400).json({ error: 'startTime must be a whole-hour time, such as 17:00.' });
        }
        if (paymentMethod !== 'on_site' && paymentMethod !== 'online') {
            return res.status(400).json({ error: 'paymentMethod must be on_site or online.' });
        }
        if (paymentMethod === 'online') {
            return res.status(501).json({
                error: 'Online payment is not set up yet. Choose on_site for now.',
            });
        }

        const groundResult = await pool.query(
            `SELECT id, price_per_hour, opening_time, closing_time, rules, is_available
             FROM grounds
             WHERE id = $1`,
            [groundId]
        );
        if (groundResult.rows.length === 0) {
            return res.status(404).json({ error: 'Ground not found.' });
        }

        const ground = groundResult.rows[0];
        if (ground.is_available !== true) {
            return res.status(409).json({ error: 'This ground is not currently available for booking.' });
        }

        const selectedStart = timeInMinutes(startTime);
        if (
            selectedStart < timeInMinutes(ground.opening_time) ||
            selectedStart + 60 > timeInMinutes(ground.closing_time)
        ) {
            return res.status(400).json({ error: 'The selected one-hour slot is outside this ground’s opening hours.' });
        }

        const pastSlot = await pool.query(
            `SELECT $1::date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                    OR (
                        $1::date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                        AND $2::time <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::time
                    ) AS is_past`,
            [bookingDate, startTime]
        );
        if (pastSlot.rows[0].is_past) {
            return res.status(400).json({ error: 'A booking must be for a future time.' });
        }

        const result = await pool.query(
            `INSERT INTO bookings (
                user_id, ground_id, booking_date, start_time, end_time,
                booking_status, payment_method, payment_status,
                price_at_booking, rules_at_booking
             )
             SELECT $1, g.id, $3::date, $4::time, ($4::time + INTERVAL '1 hour')::time,
                    'pending', 'on_site', 'unpaid', g.price_per_hour, COALESCE(g.rules, '')
             FROM grounds g
             WHERE g.id = $2
               AND g.is_available IS TRUE
               AND g.opening_time <= $4::time
               AND g.closing_time >= $4::time + INTERVAL '1 hour'
             RETURNING id, ground_id, booking_date::text AS booking_date, start_time, end_time,
                       booking_status, payment_method, payment_status,
                       price_at_booking, rules_at_booking, created_at`,
            [userId, groundId, bookingDate, startTime]
        );
        if (result.rows.length === 0) {
            return res.status(409).json({ error: 'The ground availability or hours changed. Please try again.' });
        }

        const notified = await notifyOwnerOfBookingRequest(result.rows[0].id);
        return res.status(201).json({
            message: notified
                ? 'Booking request sent. The ground owner must confirm it before it is reserved.'
                : 'Booking request saved, but the ground owner could not be notified by email.',
            booking: result.rows[0],
        });
    } catch (error: unknown) {
        if (error instanceof Error && 'code' in error && error.code === '23505') {
            return res.status(409).json({ error: 'This time slot has already been booked.' });
        }
        console.error('Create Booking Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const getMyBookings = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = getUserId(req, res);
    if (!userId) return;

    try {
        const result = await pool.query(
            `SELECT b.id, b.ground_id, g.name AS ground_name, g.location,
                    b.booking_date::text AS booking_date, b.start_time, b.end_time, b.booking_status,
                    b.payment_method, b.payment_status, b.price_at_booking,
                    b.rules_at_booking, b.created_at,
                    r.id AS review_id, r.rating AS review_rating, r.comment AS review_comment,
                    (
                        b.booking_status = 'confirmed'
                        AND (b.booking_date + b.end_time) <=
                            (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')
                    ) AS can_review
             FROM bookings b
             JOIN grounds g ON g.id = b.ground_id
             LEFT JOIN public.reviews r ON r.booking_id = b.id
             WHERE b.user_id = $1
             ORDER BY b.booking_date DESC, b.start_time DESC`,
            [userId]
        );
        return res.status(200).json({ bookings: result.rows });
    } catch (error) {
        console.error('Get My Bookings Error:', error);
        if (isMissingReviewTable(error)) {
            return res.status(503).json({ error: reviewSchemaSetupMessage });
        }
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const cancelBooking = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = getUserId(req, res);
    if (!userId) return;

    try {
        const bookingId = Number(req.params.id);
        if (!Number.isInteger(bookingId) || bookingId <= 0) {
            return res.status(400).json({ error: 'Invalid booking ID.' });
        }

        const result = await pool.query(
            `UPDATE bookings
             SET booking_status = 'cancelled'
             WHERE id = $1
               AND user_id = $2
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
            [bookingId, userId]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Booking not found or it can no longer be cancelled.' });
        }

        const notified = await notifyOwnerOfPlayerCancellation(bookingId);
        return res.status(200).json({
            message: notified
                ? 'Booking cancelled successfully. The ground owner was notified by email.'
                : 'Booking cancelled successfully, but the ground owner could not be notified by email.',
            booking: result.rows[0],
        });
    } catch (error) {
        console.error('Cancel Booking Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const confirmGroundBooking = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = getUserId(req, res);
    if (!userId) return;

    try {
        const bookingId = Number(req.params.id);
        if (!Number.isInteger(bookingId) || bookingId <= 0) {
            return res.status(400).json({ error: 'Invalid booking ID.' });
        }

        const result = await pool.query(
            `UPDATE bookings b
             SET booking_status = 'confirmed'
             FROM grounds g
             WHERE b.id = $1
               AND b.ground_id = g.id
               AND g.owner_id = $2
               AND b.booking_status = 'pending'
               AND (
                    b.booking_date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                    OR (
                        b.booking_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                        AND b.start_time > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::time
                    )
               )
             RETURNING b.id, b.booking_status`,
            [bookingId, userId]
        );
        if (result.rows.length === 0) {
            return res.status(409).json({
                error: 'Pending booking not found, not managed by you, or its start time has passed.',
            });
        }

        const notified = await notifyPlayerOfBookingDecision(bookingId, 'confirmed');
        return res.status(200).json({
            message: notified
                ? 'Booking confirmed and the player was notified by email.'
                : 'Booking confirmed, but the player notification email could not be sent.',
            booking: result.rows[0],
        });
    } catch (error) {
        console.error('Confirm Ground Booking Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const cancelGroundBooking = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = getUserId(req, res);
    if (!userId) return;

    try {
        const bookingId = Number(req.params.id);
        if (!Number.isInteger(bookingId) || bookingId <= 0) {
            return res.status(400).json({ error: 'Invalid booking ID.' });
        }

        const result = await pool.query(
            `UPDATE bookings b
             SET booking_status = 'cancelled'
             FROM grounds g
             WHERE b.id = $1
               AND b.ground_id = g.id
               AND g.owner_id = $2
               AND b.booking_status IN ('pending', 'confirmed')
               AND b.payment_status <> 'paid'
               AND (
                    b.booking_date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                    OR (
                        b.booking_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                        AND b.start_time > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::time
                    )
               )
             RETURNING b.id, b.booking_status`,
            [bookingId, userId]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({
                error: 'Booking not found, not managed by you, already paid, or no longer cancellable.',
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
        console.error('Cancel Ground Booking Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const markGroundBookingPaid = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = getUserId(req, res);
    if (!userId) return;

    try {
        const bookingId = Number(req.params.id);
        if (!Number.isInteger(bookingId) || bookingId <= 0) {
            return res.status(400).json({ error: 'Invalid booking ID.' });
        }

        const result = await pool.query(
            `UPDATE bookings b
             SET payment_status = 'paid'
             FROM grounds g
             WHERE b.id = $1
               AND b.ground_id = g.id
               AND g.owner_id = $2
               AND b.booking_status = 'confirmed'
               AND b.payment_method = 'on_site'
               AND b.payment_status IN ('unpaid', 'pending')
             RETURNING b.id, b.payment_status`,
            [bookingId, userId]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({
                error: 'Unpaid on-site booking not found or not managed by you.',
            });
        }

        return res.status(200).json({
            message: 'On-site payment marked as paid.',
            booking: result.rows[0],
        });
    } catch (error) {
        console.error('Mark Ground Booking Paid Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};
