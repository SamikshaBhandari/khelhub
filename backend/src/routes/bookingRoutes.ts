import { Router } from 'express';
import {
    cancelBooking,
    createBooking,
    getAvailability,
    getMyBookings,
} from '../controllers/bookingController.js';
import { authenticateUser } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/availability', getAvailability);
router.use(authenticateUser);
router.get('/', getMyBookings);
router.post('/', createBooking);
router.patch('/:id/cancel', cancelBooking);

export default router;
