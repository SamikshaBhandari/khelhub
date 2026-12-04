import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import pool from '../config/db.js';

export interface AuthRequest extends Request {
    user?: {
        id: number;
        email: string;
        role: string;
        sid: number;
    };
}

export const authenticateUser = async (req: AuthRequest, res: Response, next: NextFunction): Promise<any> => {
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
        console.error('JWT_SECRET is not configured.');
        return res.status(500).json({ error: 'Authentication is not configured.' });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Access denied! No token provided.' });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token || token.includes(' ')) {
        return res.status(401).json({ error: 'Invalid or expired token!' });
    }

    let decoded: jwt.JwtPayload;
    try {
        const verified = jwt.verify(token, jwtSecret);
        if (typeof verified !== 'object' || verified === null) {
            return res.status(401).json({ error: 'Invalid or expired token!' });
        }
        decoded = verified;
    } catch {
        return res.status(401).json({ error: 'Invalid or expired token!' });
    }

    if (
        typeof decoded.id !== 'number' ||
        !Number.isInteger(decoded.id) ||
        typeof decoded.email !== 'string' ||
        typeof decoded.role !== 'string' ||
        typeof decoded.sid !== 'number' ||
        !Number.isInteger(decoded.sid)
    ) {
        return res.status(401).json({ error: 'Invalid or expired token!' });
    }

    try {
        const session = await pool.query(
            `SELECT 1
             FROM public.auth_sessions
             WHERE id = $1
               AND user_id = $2
               AND expires_at > CURRENT_TIMESTAMP`,
            [decoded.sid, decoded.id]
        );
        if (session.rows.length === 0) {
            return res.status(401).json({ error: 'Session expired. Please sign in again.' });
        }
    } catch (error) {
        console.error('Authentication Session Check Error:', error);
        return res.status(500).json({ error: 'We could not verify your session. Please try again.' });
    }

    req.user = {
        id: decoded.id,
        email: decoded.email,
        role: decoded.role,
        sid: decoded.sid,
    };
    return next();
};