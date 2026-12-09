import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pool from '../config/db.js';
import { AuthRequest } from '../middleware/authMiddleware.js';

const groundImageDirectory = path.resolve(__dirname, '../../uploads/grounds');

const getImageExtension = (file: Express.Multer.File): string | null => {
    const bytes = file.buffer;
    if (
        file.mimetype === 'image/jpeg' &&
        bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff
    ) return 'jpg';
    if (
        file.mimetype === 'image/png' &&
        bytes.length >= 8 &&
        bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ) return 'png';
    if (
        file.mimetype === 'image/webp' &&
        bytes.length >= 12 &&
        bytes.toString('ascii', 0, 4) === 'RIFF' &&
        bytes.toString('ascii', 8, 12) === 'WEBP'
    ) return 'webp';
    return null;
};

const editableFields = {
    name: 'name',
    location: 'location',
    mapUrl: 'map_url',
    pricePerHour: 'price_per_hour',
    openingTime: 'opening_time',
    closingTime: 'closing_time',
    facilities: 'facilities',
    rules: 'rules',
    description: 'description',
    images: 'images',
    isAvailable: 'is_available',
} as const;

const getUserId = (req: AuthRequest, res: Response): number | undefined => {
    const userId = req.user?.id;
    if (!userId) {
        res.status(401).json({ error: 'Authentication required.' });
    }
    return userId;
};

const isValidPrice = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0;

const isWholeHour = (value: unknown): value is string =>
    typeof value === 'string' && /^(?:[01]\d|2[0-3]):00$/.test(value);

const isStringArray = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((item) => typeof item === 'string');

export const uploadGroundImages = async (req: AuthRequest, res: Response): Promise<any> => {
    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) {
        return res.status(400).json({ error: 'Select at least one image to upload.' });
    }

    const preparedFiles = files.map((file) => ({
        file,
        extension: getImageExtension(file),
    }));
    if (preparedFiles.some(({ extension }) => extension === null)) {
        return res.status(400).json({ error: 'One or more files are not valid JPEG, PNG, or WebP images.' });
    }

    const savedPaths: string[] = [];
    try {
        await mkdir(groundImageDirectory, { recursive: true });
        const images: string[] = [];
        for (const { file, extension } of preparedFiles) {
            const fileName = `${randomUUID()}.${extension}`;
            const filePath = path.join(groundImageDirectory, fileName);
            await writeFile(filePath, file.buffer, { flag: 'wx' });
            savedPaths.push(filePath);
            images.push(`/uploads/grounds/${fileName}`);
        }
        return res.status(201).json({ images });
    } catch (error) {
        await Promise.all(savedPaths.map(async (filePath) => {
            try {
                await unlink(filePath);
            } catch (cleanupError) {
                console.error('Ground Image Cleanup Error:', cleanupError);
            }
        }));
        console.error('Upload Ground Images Error:', error);
        return res.status(500).json({ error: 'We could not save the selected images.' });
    }
};

export const getMyGrounds = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = getUserId(req, res);
    if (!userId) return;

    try {
        const result = await pool.query(
            'SELECT * FROM grounds WHERE owner_id = $1 ORDER BY id',
            [userId]
        );
        return res.status(200).json({ grounds: result.rows });
    } catch (error) {
        console.error('Get My Grounds Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const createGround = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = getUserId(req, res);
    if (!userId) return;

    try {
        const {
            name,
            location,
            mapUrl,
            pricePerHour,
            openingTime,
            closingTime,
            facilities,
            rules,
            description,
            images,
            isAvailable,
        } = req.body;

        if (typeof name !== 'string' || !name.trim()) {
            return res.status(400).json({ error: 'name is required.' });
        }
        if (typeof location !== 'string' || !location.trim()) {
            return res.status(400).json({ error: 'location is required.' });
        }
        if (!isValidPrice(pricePerHour)) {
            return res.status(400).json({ error: 'pricePerHour must be a non-negative number.' });
        }
        if (
            !isWholeHour(openingTime) ||
            !isWholeHour(closingTime) ||
            openingTime >= closingTime
        ) {
            return res.status(400).json({
                error: 'openingTime and closingTime must be whole hours, and closingTime must be later.',
            });
        }
        if (mapUrl !== undefined && mapUrl !== null && typeof mapUrl !== 'string') {
            return res.status(400).json({ error: 'mapUrl must be a string or null.' });
        }
        if (facilities !== undefined && !isStringArray(facilities)) {
            return res.status(400).json({ error: 'facilities must be an array of strings.' });
        }
        if (rules !== undefined && rules !== null && typeof rules !== 'string') {
            return res.status(400).json({ error: 'rules must be a string or null.' });
        }
        if (description !== undefined && description !== null && typeof description !== 'string') {
            return res.status(400).json({ error: 'description must be a string or null.' });
        }
        if (images !== undefined && !isStringArray(images)) {
            return res.status(400).json({ error: 'images must be an array of strings.' });
        }
        if (isAvailable !== undefined && typeof isAvailable !== 'boolean') {
            return res.status(400).json({ error: 'isAvailable must be a boolean.' });
        }

        const result = await pool.query(
            `INSERT INTO grounds (
                owner_id, name, sport_type, location, map_url, price_per_hour,
                opening_time, closing_time, facilities, rules, description, images, is_available
             )
             VALUES ($1, $2, 'Futsal', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             RETURNING *`,
            [
                userId,
                name.trim(),
                location.trim(),
                mapUrl ?? null,
                pricePerHour,
                openingTime,
                closingTime,
                facilities ?? [],
                rules ?? null,
                description ?? null,
                images ?? [],
                isAvailable ?? true,
            ]
        );

        return res.status(201).json({
            message: 'Ground created successfully.',
            ground: result.rows[0],
        });
    } catch (error) {
        console.error('Create Ground Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const updateMyGround = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = getUserId(req, res);
    if (!userId) return;

    try {
        const groundId = Number(req.params.id);
        if (!Number.isInteger(groundId) || groundId <= 0) {
            return res.status(400).json({ error: 'Invalid ground ID.' });
        }
        if (
            typeof req.body !== 'object' ||
            req.body === null ||
            Array.isArray(req.body)
        ) {
            return res.status(400).json({ error: 'A JSON object with ground fields is required.' });
        }

        const updates: Array<{ column: string; value: unknown }> = [];
        for (const [field, column] of Object.entries(editableFields)) {
            if (Object.prototype.hasOwnProperty.call(req.body, field)) {
                updates.push({ column, value: req.body[field] });
            }
        }
        if (updates.length === 0) {
            return res.status(400).json({ error: 'Provide at least one supported ground field to update.' });
        }

        for (const update of updates) {
            if (
                ['name', 'location'].includes(update.column) &&
                (typeof update.value !== 'string' || !update.value.trim())
            ) {
                return res.status(400).json({ error: `${update.column} must be a non-empty string.` });
            }
            if (update.column === 'price_per_hour' && !isValidPrice(update.value)) {
                return res.status(400).json({ error: 'pricePerHour must be a non-negative number.' });
            }
            if (
                ['opening_time', 'closing_time'].includes(update.column) &&
                !isWholeHour(update.value)
            ) {
                return res.status(400).json({ error: `${update.column} must be a whole-hour time.` });
            }
            if (
                ['facilities', 'images'].includes(update.column) &&
                !isStringArray(update.value)
            ) {
                return res.status(400).json({ error: `${update.column} must be an array of strings.` });
            }
            if (update.column === 'is_available' && typeof update.value !== 'boolean') {
                return res.status(400).json({ error: 'isAvailable must be a boolean.' });
            }
            if (
                ['map_url', 'rules', 'description'].includes(update.column) &&
                update.value !== null &&
                typeof update.value !== 'string'
            ) {
                return res.status(400).json({ error: `${update.column} must be a string or null.` });
            }
        }

        const existingGround = await pool.query(
            `SELECT opening_time, closing_time
             FROM grounds
             WHERE id = $1 AND owner_id = $2`,
            [groundId, userId]
        );
        if (existingGround.rows.length === 0) {
            return res.status(404).json({ error: 'Ground not found or not managed by you.' });
        }

        const requestedOpening = updates.find((item) => item.column === 'opening_time')?.value;
        const requestedClosing = updates.find((item) => item.column === 'closing_time')?.value;
        const openingTime = typeof requestedOpening === 'string'
            ? requestedOpening
            : String(existingGround.rows[0].opening_time).slice(0, 5);
        const closingTime = typeof requestedClosing === 'string'
            ? requestedClosing
            : String(existingGround.rows[0].closing_time).slice(0, 5);

        if (openingTime >= closingTime) {
            return res.status(400).json({ error: 'closingTime must be later than openingTime.' });
        }
        if (requestedOpening !== undefined || requestedClosing !== undefined) {
            const conflicts = await pool.query(
                `SELECT id
                 FROM bookings
                 WHERE ground_id = $1
                   AND booking_status IN ('pending', 'confirmed')
                   AND booking_date >=
                       (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                   AND (start_time < $2::time OR end_time > $3::time)
                 LIMIT 1`,
                [groundId, openingTime, closingTime]
            );
            if (conflicts.rows.length > 0) {
                return res.status(409).json({
                    error: 'Opening hours cannot change because an active booking falls outside the new hours.',
                });
            }
        }

        const values: unknown[] = [];
        const setClauses = updates.map((update, index) => {
            const value = ['name', 'location'].includes(update.column) &&
                typeof update.value === 'string'
                ? update.value.trim()
                : update.value;
            values.push(value);
            return `${update.column} = $${index + 1}`;
        });
        values.push(groundId, userId);

        const result = await pool.query(
            `UPDATE grounds
             SET ${setClauses.join(', ')}
             WHERE id = $${values.length - 1} AND owner_id = $${values.length}
             RETURNING *`,
            values
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Ground not found or not managed by you.' });
        }

        return res.status(200).json({
            message: 'Ground updated successfully.',
            ground: result.rows[0],
        });
    } catch (error) {
        console.error('Update Ground Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const getMyGroundBookings = async (req: AuthRequest, res: Response): Promise<any> => {
    const userId = getUserId(req, res);
    if (!userId) return;

    try {
        const result = await pool.query(
            `SELECT b.id, b.user_id, u.name AS player_name, u.phone AS player_phone,
                    b.ground_id, g.name AS ground_name, b.booking_date::text AS booking_date,
                    b.start_time, b.end_time, b.booking_status, b.payment_method,
                    b.payment_status, b.price_at_booking, b.rules_at_booking, b.created_at,
                    (
                        b.booking_status = 'pending'
                        AND (
                            b.booking_date > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                            OR (
                                b.booking_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::date
                                AND b.start_time > (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kathmandu')::time
                            )
                        )
                    ) AS can_confirm
             FROM bookings b
             JOIN grounds g ON g.id = b.ground_id
             JOIN users u ON u.id = b.user_id
             WHERE g.owner_id = $1
             ORDER BY CASE WHEN b.booking_status = 'pending' THEN 0 ELSE 1 END,
                      b.booking_date DESC, b.start_time DESC`,
            [userId]
        );
        return res.status(200).json({ bookings: result.rows });
    } catch (error) {
        console.error('Get My Ground Bookings Error:', error);
        return res.status(500).json({ error: 'Internal Server Error' });
    }
};
