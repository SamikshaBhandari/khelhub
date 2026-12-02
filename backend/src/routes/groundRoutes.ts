import { Router } from 'express';
import { getAllGrounds, getGroundById } from '../controllers/groundController.js';
import { getGroundReviews } from '../controllers/reviewController.js';

const router = Router();

// GET /api/grounds
router.get('/', getAllGrounds);

router.get('/:id/reviews', getGroundReviews);

// GET /api/grounds/:id 
router.get('/:id', getGroundById);

export default router;