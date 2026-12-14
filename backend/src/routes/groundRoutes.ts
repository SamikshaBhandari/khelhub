import { Router } from 'express';
import { getAllGrounds, getGroundById } from '../controllers/groundController.js';
import { getGroundReviews } from '../controllers/reviewController.js';

const router = Router();

router.get('/', getAllGrounds);

router.get('/:id/reviews', getGroundReviews);

router.get('/:id', getGroundById);

export default router;