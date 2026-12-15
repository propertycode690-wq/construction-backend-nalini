const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const { getPrismaClient } = require('../config/prisma');
const { AppError } = require('../utils/AppError');

function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.query && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

async function authenticate(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required.');
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.jwtAccessSecret);
    } catch {
      throw new AppError(401, 'INVALID_TOKEN', 'Session expired or invalid token.');
    }

    const prisma = getPrismaClient();
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: {
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
        propertyAccesses: {
          select: { propertyId: true },
        },
      },
    });

    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'User account no longer exists.');
    }

    if (user.status !== 'ACTIVE') {
      throw new AppError(403, 'USER_INACTIVE', 'Your user account is inactive.');
    }

    const permissionKeys = user.role.permissions.map((rp) => rp.permission.key);
    const assignedPropertyIds = user.propertyAccesses.map((pa) => pa.propertyId);

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      title: user.title,
      avatar: user.avatar,
      status: user.status,
      roleCode: user.role.code,
      roleName: user.role.name,
      permissions: permissionKeys,
      assignedPropertyIds,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  authenticate,
  extractBearerToken,
};
