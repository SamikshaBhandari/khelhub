import { Router } from 'express';
import {
    getOwnerRequests,
    reviewOwnerRequest,
} from '../controllers/ownerApplicationController.js';
import { authenticateUser } from '../middleware/authMiddleware.js';
import { requireRoles } from '../middleware/roleMiddleware.js';

const router = Router();

router.use(authenticateUser, requireRoles('admin'));
router.get('/owner-requests', getOwnerRequests);
router.patch('/owner-requests/:id', reviewOwnerRequest);

export default router;
