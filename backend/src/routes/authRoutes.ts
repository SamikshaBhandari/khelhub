import { Router } from 'express';
import { register, login, verifyEmail, changePassword } from '../controllers/authController.js';
import { authenticateUser } from '../middleware/authMiddleware.js';

const router = Router();
router.post('/register', register);
router.post('/verify-email', verifyEmail);
router.post('/login', login);
router.post('/change-password', authenticateUser, changePassword);


export default router;