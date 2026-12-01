import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthRequest extends Request {
    user?: {
        id: number;
        email: string;
        role: string;
    };
}

export const authenticateUser = (req: AuthRequest, res: Response, next: NextFunction): any => {
    try {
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

        const decoded = jwt.verify(token, jwtSecret);
        if (
            typeof decoded !== 'object' ||
            decoded === null ||
            typeof decoded.id !== 'number' ||
            !Number.isInteger(decoded.id) ||
            typeof decoded.email !== 'string' ||
            typeof decoded.role !== 'string'
        ) {
            return res.status(401).json({ error: 'Invalid or expired token!' });
        }
        req.user = {
            id: decoded.id,
            email: decoded.email,
            role: decoded.role,
        };
        next();
    } catch (err) {
        return res.status(401).json({ error: 'Invalid or expired token!' });
    }
};