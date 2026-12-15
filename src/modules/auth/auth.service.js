const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { env } = require('../../config/env');
const { getPrismaClient } = require('../../config/prisma');
const { AppError } = require('../../utils/AppError');
const { serializeUser } = require('../../utils/serializers');

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role.code,
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
}

async function loginWithCredentials({ email, password }) {
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    include: {
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
      propertyAccesses: { select: { propertyId: true } },
    },
  });

  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError(403, 'USER_INACTIVE', 'This account is inactive.');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const token = signAccessToken(user);
  return {
    token,
    user: serializeUser(user),
  };
}

async function getCurrentUserProfile(userId) {
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
      propertyAccesses: { select: { propertyId: true } },
    },
  });
  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'User not found.');
  }
  return serializeUser(user);
}

async function changePassword(userId, { currentPassword, newPassword }) {
  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'User not found.');
  }

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    throw new AppError(400, 'INVALID_PASSWORD', 'Current password is incorrect.');
  }

  const newHash = await bcrypt.hash(newPassword, 10);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: newHash },
  });

  return { changed: true };
}

module.exports = {
  loginSchema,
  changePasswordSchema,
  loginWithCredentials,
  getCurrentUserProfile,
  changePassword,
};
