import { Router } from 'express';
import {
    register,
    login,
    logout,
    refreshSession,
    verifyEmail,
    changePassword,
    resendVerificationCode,
    requestPasswordReset,
    confirmPasswordReset,
} from '../controllers/authController.js';
import { authenticateUser } from '../middleware/authMiddleware.js';

const router = Router();
router.post('/register', register);
router.post('/verify-email', verifyEmail);
router.post('/resend-verification', resendVerificationCode);
router.post('/password-reset/request', requestPasswordReset);
router.post('/password-reset/confirm', confirmPasswordReset);
router.post('/login', login);
router.post('/refresh', refreshSession);
router.post('/logout', logout);
router.post('/change-password', authenticateUser, changePassword);


export default router;