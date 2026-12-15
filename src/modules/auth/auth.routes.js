const express = require('express');
const rateLimit = require('express-rate-limit');
const { asyncHandler } = require('../../utils/asyncHandler');
const { sendSuccess } = require('../../utils/apiResponse');
const { validate } = require('../../middleware/validate');
const { authenticate } = require('../../middleware/authenticate');
const authService = require('./auth.service');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many login attempts. Please wait a few minutes and try again.',
    },
  },
});

router.post(
  '/login',
  loginLimiter,
  validate({ body: authService.loginSchema }),
  asyncHandler(async (req, res) => {
    const result = await authService.loginWithCredentials(req.body);
    return sendSuccess(res, result);
  })
);

router.post(
  '/logout',
  authenticate,
  asyncHandler(async (_req, res) => {
    return sendSuccess(res, { loggedOut: true });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await authService.getCurrentUserProfile(req.user.id);
    return sendSuccess(res, { user });
  })
);

router.post(
  '/change-password',
  authenticate,
  validate({ body: authService.changePasswordSchema }),
  asyncHandler(async (req, res) => {
    const result = await authService.changePassword(req.user.id, req.body);
    return sendSuccess(res, result);
  })
);

module.exports = router;
