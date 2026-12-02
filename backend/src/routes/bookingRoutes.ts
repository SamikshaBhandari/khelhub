import { Router } from 'express';
import {
    cancelBooking,
    createBooking,
    getAvailability,
    getMyBookings,
} from '../controllers/bookingController.js';
import { upsertBookingReview } from '../controllers/reviewController.js';
import { authenticateUser } from '../middleware/authMiddleware.js';
import { requireRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.get('/availability', getAvailability);
router.get('/', authenticateUser, requireRoles('user'), getMyBookings);
router.post('/', authenticateUser, requireRoles('user'), createBooking);
router.put('/:id/review', authenticateUser, requireRoles('user'), upsertBookingReview);
router.patch('/:id/cancel', authenticateUser, requireRoles('user'), cancelBooking);

export default router;
