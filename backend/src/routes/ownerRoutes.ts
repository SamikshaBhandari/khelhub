import { Router } from 'express';
import {
    createGround,
    getMyGroundBookings,
    getMyGrounds,
    updateMyGround,
} from '../controllers/ownerController.js';
import { authenticateUser } from '../middleware/authMiddleware.js';
import { requireRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.use(authenticateUser, requireRoles('owner'));
router.get('/grounds', getMyGrounds);
router.post('/grounds', createGround);
router.patch('/grounds/:id', updateMyGround);
router.get('/bookings', getMyGroundBookings);

export default router;
