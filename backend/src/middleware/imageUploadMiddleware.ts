import multer from 'multer';
import type { NextFunction, Request, Response } from 'express';

const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 5,
    },
    fileFilter: (_req, file, callback) => {
        const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'];
        if (!acceptedTypes.includes(file.mimetype)) {
            callback(new Error('Only JPEG, PNG, and WebP image files are supported.'));
            return;
        }
        callback(null, true);
    },
}).array('images', 5);

export const uploadGroundImagesMiddleware = (
    req: Request,
    res: Response,
    next: NextFunction,
): void => {
    imageUpload(req, res, (error?: unknown) => {
        if (!error) {
            next();
            return;
        }
        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({ error: 'Each image must be 5 MB or smaller.' });
            return;
        }
        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_COUNT') {
            res.status(400).json({ error: 'Upload no more than 5 images at a time.' });
            return;
        }
        if (error instanceof Error) {
            res.status(400).json({ error: error.message });
            return;
        }
        console.error('Ground Image Upload Error:', error);
        res.status(400).json({ error: 'The selected images could not be uploaded.' });
    });
};
