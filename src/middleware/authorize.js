const { AppError } = require('../utils/AppError');
const { ROLE_CODES } = require('../constants/roles');
const { getPrismaClient } = require('../config/prisma');

/**
 * Centralized permission check. Default-deny whenever a permission is missing.
 */
function requirePermission(...requiredKeys) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
    }
    const userPerms = new Set(req.user.permissions || []);
    const hasAll = requiredKeys.every((key) => userPerms.has(key));
    if (!hasAll) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          'Your role does not have permission to perform this action.'
        )
      );
    }
    return next();
  };
}

/**
 * Verifies the user is assigned to the target propertyId (Two-dimensional access check).
 * Admins with full-portfolio role (`ADMIN`) bypass per-row restriction if desired,
 * or check `workspace_settings.autoRestrictUnassignedProperties`.
 */
async function assertUserHasPropertyAccess(user, propertyId) {
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
  }
  if (!propertyId) {
    throw new AppError(400, 'BAD_REQUEST', 'Target propertyId could not be resolved.');
  }
  if (user.roleCode === ROLE_CODES.ADMIN) {
    return true;
  }

  const prisma = getPrismaClient();
  const settings = await prisma.workspaceSetting.findUnique({
    where: { id: 'default' },
    select: { autoRestrictUnassignedProperties: true },
  });

  if (settings && settings.autoRestrictUnassignedProperties === false) {
    return true;
  }

  const access = await prisma.userPropertyAccess.findUnique({
    where: {
      userId_propertyId: {
        userId: user.id,
        propertyId,
      },
    },
  });

  if (!access) {
    throw new AppError(
      403,
      'PROPERTY_ACCESS_DENIED',
      'You do not have access to this residential property.'
    );
  }
  return true;
}

/**
 * Express middleware that resolves the real parent propertyId using an async resolver
 * (never trusting a client-supplied propertyId when loading child resources).
 */
function requirePropertyAccess(resolvePropertyId) {
  return async (req, _res, next) => {
    try {
      const propertyId = await resolvePropertyId(req, getPrismaClient());
      if (!propertyId) {
        throw new AppError(404, 'NOT_FOUND', 'Requested resource was not found.');
      }
      await assertUserHasPropertyAccess(req.user, propertyId);
      req.resolvedPropertyId = propertyId;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Helper to return Prisma `where` clause scoping properties to the authenticated user.
 */
async function getAccessiblePropertyWhere(user) {
  if (user.roleCode === ROLE_CODES.ADMIN) {
    return { archivedAt: null };
  }
  const prisma = getPrismaClient();
  const settings = await prisma.workspaceSetting.findUnique({
    where: { id: 'default' },
    select: { autoRestrictUnassignedProperties: true },
  });
  if (settings && settings.autoRestrictUnassignedProperties === false) {
    return { archivedAt: null };
  }
  return {
    archivedAt: null,
    userAccesses: {
      some: { userId: user.id },
    },
  };
}

module.exports = {
  requirePermission,
  assertUserHasPropertyAccess,
  requirePropertyAccess,
  getAccessiblePropertyWhere,
};
