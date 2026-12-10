import { Router } from 'express';
import {
    getOwnerRequests,
    reviewOwnerRequest,
} from '../controllers/ownerApplicationController.js';
import {
    cancelBookingAsAdmin,
    deleteUser,
    getBookings,
    getGrounds,
    getReviews,
    getUsers,
    updateUser,
    updateGroundAvailability,
    updateReviewVisibility,
} from '../controllers/adminController.js';
import { authenticateUser } from '../middleware/authMiddleware.js';
import { requireRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.use(authenticateUser, requireRoles('admin'));
router.get('/owner-requests', getOwnerRequests);
router.patch('/owner-requests/:id', reviewOwnerRequest);
router.get('/users', getUsers);
router.patch('/users/:id', updateUser);
router.delete('/users/:id', deleteUser);
router.get('/grounds', getGrounds);
router.patch('/grounds/:id/availability', updateGroundAvailability);
router.get('/bookings', getBookings);
router.patch('/bookings/:id/cancel', cancelBookingAsAdmin);
router.get('/reviews', getReviews);
router.patch('/reviews/:id/visibility', updateReviewVisibility);

export default router;
