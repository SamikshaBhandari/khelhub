import { Response, NextFunction } from 'express';
import { AuthRequest } from './authMiddleware.js';

export const requireRoles = (...allowedRoles: string[]) =>
    (req: AuthRequest, res: Response, next: NextFunction): void => {
        if (!req.user?.role || !allowedRoles.includes(req.user.role)) {
            res.status(403).json({ error: 'You do not have permission to perform this action.' });
            return;
        }

        next();
    };
