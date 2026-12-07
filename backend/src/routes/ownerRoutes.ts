import { Router } from 'express';
import {
    createGround,
    getMyGroundBookings,
    getMyGrounds,
    updateMyGround,
    uploadGroundImages,
} from '../controllers/ownerController.js';
import {
    cancelGroundBooking,
    confirmGroundBooking,
    markGroundBookingPaid,
} from '../controllers/bookingController.js';
import { authenticateUser } from '../middleware/authMiddleware.js';
import { requireRoles } from '../middleware/roleMiddleware.js';
import { uploadGroundImagesMiddleware } from '../middleware/imageUploadMiddleware.js';

const router = Router();

router.use(authenticateUser, requireRoles('owner'));
router.post('/grounds/images', uploadGroundImagesMiddleware, uploadGroundImages);
router.get('/grounds', getMyGrounds);
router.post('/grounds', createGround);
router.patch('/grounds/:id', updateMyGround);
router.get('/bookings', getMyGroundBookings);
router.patch('/bookings/:id/confirm', confirmGroundBooking);
router.patch('/bookings/:id/cancel', cancelGroundBooking);
router.patch('/bookings/:id/payment', markGroundBookingPaid);

export default router;
