const express = require('express');
const { selectQuotaMiddleware } = require('../middleware/quotaValidation');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const {
  register,
  login,
  forgotPassword,
  resetPassword,
  getMe,
  logout,
  refresh,
  changePassword,
  forceResetPassword,
  updateProfile
} = require('../controllers/authController');
const { authenticateToken } = require('../middleware/authMiddleware');

// Rate limiters khusus endpoint auth
const loginLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 menit
  max: 5, // max 5 percobaan per menit per IP
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Terlalu banyak percobaan login. Coba lagi dalam beberapa saat.'
  }
});

const forgotLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 menit
  max: 3, // batasi request lupa password
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Terlalu banyak permintaan. Coba lagi dalam beberapa saat.'
  }
});

router.post('/register', selectQuotaMiddleware, register);
router.post('/login', loginLimiter, login);
router.post('/forgot-password', forgotLimiter, forgotPassword);
router.post('/reset-password', resetPassword);
router.get('/me', authenticateToken, getMe);
router.patch('/profile', authenticateToken, updateProfile);
router.post('/change-password', authenticateToken, changePassword);
router.post('/logout', logout);
router.post('/refresh', refresh);
// DEV/maintenance only: force reset user password guarded by env secret
router.post('/force-reset-password', forceResetPassword);

module.exports = router;
