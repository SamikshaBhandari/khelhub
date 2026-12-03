import { Request, Response } from 'express';
import pool from '../config/db.js';
import { AuthRequest } from '../middleware/authMiddleware.js';
import { isMissingReviewTable, reviewSchemaSetupMessage } from '../utils/reviewSchemaError.js';

export const getGroundReviews = async (req: Request, res: Response): Promise<any> => {
    try {
        const groundId = Number(req.params.id);
        if (!Number.isInteger(groundId) || groundId <= 0) {
            return res.status(400).json({ error: 'Invalid ground ID.' });
        }

        const result = await pool.query(
            `SELECT r.id, r.rating, r.comment, r.created_at, r.updated_at,
                    split_part(u.name, ' ', 1) AS player_name,
                    b.booking_date::text AS booking_date
             FROM public.reviews r
             JOIN public.bookings b ON b.id = r.booking_id
             JOIN public.users u ON u.id = b.user_id
             WHERE b.ground_id = $1
             ORDER BY r.created_at DESC, r.id DESC
             LIMIT 50`,
            [groundId]
        );
        return res.status(200).json({ reviews: result.rows });
    } catch (error) {
        console.error('Get Ground Reviews Error:', error);
        if (isMissingReviewTable(error)) {
            return res.status(503).json({ error: reviewSchemaSetupMessage });
        }
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const upsertBookingReview = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = req.user?.id;
    if (!userId) {
        return res.status(401).json({ error: 'Authentication required.' });
    }

    try {
        const bookingId = Number(req.params.id);
        if (!Number.isInteger(bookingId) || bookingId <= 0) {
            return res.status(400).json({ error: 'Invalid booking ID.' });
        }
        if (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body)) {
            return res.status(400).json({ error: 'A JSON object with a rating and optional comment is required.' });
        }

        const { rating, comment } = req.body;
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return res.status(400).json({ error: 'Rating must be a whole number from 1 to 5.' });
        }
        if (comment !== undefined && comment !== null && typeof comment !== 'string') {
            return res.status(400).json({ error: 'Comment must be text.' });
        }
        if (typeof comment === 'string' && comment.trim().length > 1000) {
            return res.status(400).json({ error: 'Comment must be 1000 characters or fewer.' });
        }

        const normalizedComment = typeof comment === 'string' && comment.trim()
            ? comment.trim()
            : null;
        const result = await pool.query(
            `INSERT INTO public.reviews (booking_id, rating, comment)
             SELECT b.id, $2, $3
             FROM public.bookings b
             WHERE b.id = $1
               AND b.user_id = $4
               AND b.booking_status = 'confirmed'
               AND (b.booking_date + b.end_time) <=
                   (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')
             ON CONFLICT (booking_id)
             DO UPDATE SET
                rating = EXCLUDED.rating,
                comment = EXCLUDED.comment,
                updated_at = CURRENT_TIMESTAMP
             RETURNING id, booking_id, rating, comment, created_at, updated_at`,
            [bookingId, rating, normalizedComment, userId]
        );
        if (result.rows.length === 0) {
            return res.status(409).json({
                error: 'Only your completed, confirmed bookings can be reviewed.',
            });
        }

        return res.status(200).json({
            message: 'Your review has been saved.',
            review: result.rows[0],
        });
    } catch (error) {
        console.error('Save Booking Review Error:', error);
        if (isMissingReviewTable(error)) {
            return res.status(503).json({ error: reviewSchemaSetupMessage });
        }
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};
