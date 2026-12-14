import { Request, Response } from 'express';
import pool from '../config/db.js';
import { isMissingReviewTable, reviewSchemaSetupMessage } from '../utils/reviewSchemaError.js';

export const getAllGrounds = async (req: Request, res: Response): Promise<any> => {
    try {

        const { sport_type, search } = req.query;

        let query = `SELECT g.*, ratings.average_rating, ratings.review_count
                     FROM grounds g
                     LEFT JOIN LATERAL (
                         SELECT ROUND(AVG(r.rating)::numeric, 1) AS average_rating,
                                COUNT(r.id)::integer AS review_count
                         FROM public.reviews r
                         JOIN public.bookings b ON b.id = r.booking_id
                         WHERE b.ground_id = g.id AND r.is_hidden IS FALSE
                     ) ratings ON TRUE
                     WHERE TRUE`;
        const values: any[] = [];
        let paramIndex = 1;

        if (sport_type && String(sport_type).trim() !== '') {
            query += ` AND LOWER(g.sport_type) = LOWER($${paramIndex++})`;
            values.push(String(sport_type).trim());
        }

        if (search && String(search).trim() !== '') {
            query += ` AND (
                         LOWER(g.name) LIKE LOWER($${paramIndex})
                         OR LOWER(g.location) LIKE LOWER($${paramIndex})
                         OR LOWER(g.sport_type) LIKE LOWER($${paramIndex})
                     )`;
            values.push(`%${String(search).trim()}%`);
            paramIndex++;
        }

        query += ' ORDER BY g.id ASC';

        const result = await pool.query(query, values);
        return res.status(200).json({ grounds: result.rows });
    } catch (err) {
        console.error('Get All Grounds Error:', err);
        if (isMissingReviewTable(err)) {
            return res.status(503).json({ error: reviewSchemaSetupMessage });
        }
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const getGroundById = async (req: Request, res: Response): Promise<any> => {
    try {
        const { id } = req.params;
        const groundId = Number(id);

        if (!Number.isInteger(groundId) || groundId <= 0) {
            return res.status(400).json({ error: 'Invalid ground ID!' });
        }

        const result = await pool.query(
            `SELECT g.*, ratings.average_rating, ratings.review_count
             FROM grounds g
             LEFT JOIN LATERAL (
                 SELECT ROUND(AVG(r.rating)::numeric, 1) AS average_rating,
                        COUNT(r.id)::integer AS review_count
                 FROM public.reviews r
                 JOIN public.bookings b ON b.id = r.booking_id
                 WHERE b.ground_id = g.id AND r.is_hidden IS FALSE
             ) ratings ON TRUE
             WHERE g.id = $1`,
            [groundId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Ground not found!' });
        }

        return res.status(200).json({ ground: result.rows[0] });
    } catch (err) {
        console.error('Get Ground By ID Error:', err);
        if (isMissingReviewTable(err)) {
            return res.status(503).json({ error: reviewSchemaSetupMessage });
        }
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};