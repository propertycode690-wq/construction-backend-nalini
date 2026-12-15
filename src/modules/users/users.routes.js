const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { getPrismaClient } = require('../../config/prisma');
const { PERMISSIONS } = require('../../constants/permissions');
const { ROLE_CODES } = require('../../constants/roles');
const { authenticate } = require('../../middleware/authenticate');
const { requirePermission } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { asyncHandler } = require('../../utils/asyncHandler');
const { sendSuccess } = require('../../utils/apiResponse');
const { AppError } = require('../../utils/AppError');
const { serializeUser } = require('../../utils/serializers');

const router = express.Router();
router.use(authenticate);

function normalizeRoleCode(roleInput) {
  const s = String(roleInput || '').trim().toUpperCase().replace(/\s+/g, '_');
  if (s === 'ADMIN') return ROLE_CODES.ADMIN;
  if (s === 'PROJECT_MANAGER') return ROLE_CODES.PROJECT_MANAGER;
  if (s === 'VIEW_ONLY') return ROLE_CODES.VIEW_ONLY;
  return null;
}

function normalizeUserStatus(statusInput) {
  const s = String(statusInput || 'ACTIVE').trim().toUpperCase();
  if (s === 'INACTIVE') return 'INACTIVE';
  if (s === 'INVITED') return 'INVITED';
  return 'ACTIVE';
}

const createUserSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().max(40).optional().nullable(),
  title: z.string().trim().max(120).optional().nullable(),
  specialty: z.string().trim().max(160).optional().nullable(),
  password: z.string().min(6).max(128).optional(),
  role: z.string().min(1),
  status: z.string().optional(),
  assignedPropertyIds: z.array(z.string()).optional(),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  title: z.string().trim().max(120).optional().nullable(),
  specialty: z.string().trim().max(160).optional().nullable(),
  role: z.string().optional(),
  status: z.string().optional(),
  assignedPropertyIds: z.array(z.string()).optional(),
});

// Safe team directory (visible to authenticated users for PM/message attribution)
router.get(
  '/',
  requirePermission(PERMISSIONS.DASHBOARD_READ),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const isUserManager = req.user.permissions.includes(PERMISSIONS.USER_MANAGE);

    const list = await prisma.user.findMany({
      include: {
        role: true,
        propertyAccesses: { select: { propertyId: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const callerAccessibleIds = new Set(req.user.assignedPropertyIds || []);

    const serialized = list.map((u) => {
      const dto = serializeUser(u);
      if (!isUserManager) {
        // Non-admins only see safe directory metadata and never unassigned property IDs
        delete dto.lastLoginAt;
        delete dto.permissions;
        dto.assignedPropertyIds = (dto.assignedPropertyIds || []).filter((pid) =>
          callerAccessibleIds.has(pid)
        );
      }
      return dto;
    });

    return sendSuccess(res, { users: serialized });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.USER_MANAGE),
  validate({ body: createUserSchema }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const b = req.body;
    const roleCode = normalizeRoleCode(b.role);
    if (!roleCode) {
      throw new AppError(400, 'INVALID_ROLE', 'Unsupported role selected.');
    }

    const existing = await prisma.user.findUnique({
      where: { email: b.email.toLowerCase() },
    });
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'A user with this email already exists.');
    }

    const role = await prisma.role.findUnique({ where: { code: roleCode } });
    if (!role) {
      throw new AppError(400, 'INVALID_ROLE', 'Role is not configured.');
    }

    const passwordHash = await bcrypt.hash(b.password || 'Password123!', 10);
    const initials = b.name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: b.name,
          email: b.email.toLowerCase(),
          phone: b.phone || null,
          title: b.title || null,
          specialty: b.specialty || null,
          avatar: initials || 'US',
          passwordHash,
          roleId: role.id,
          status: normalizeUserStatus(b.status),
        },
      });

      let targetPropertyIds = b.assignedPropertyIds || [];
      if (roleCode === ROLE_CODES.ADMIN) {
        const allProps = await tx.property.findMany({
          where: { archivedAt: null },
          select: { id: true },
        });
        targetPropertyIds = allProps.map((p) => p.id);
      }

      if (targetPropertyIds.length > 0) {
        const validProps = await tx.property.findMany({
          where: { id: { in: targetPropertyIds }, archivedAt: null },
          select: { id: true },
        });
        for (const p of validProps) {
          await tx.userPropertyAccess.create({
            data: {
              userId: user.id,
              propertyId: p.id,
              grantedByUserId: req.user.id,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          action: 'USER_CREATED',
          entityType: 'User',
          entityId: user.id,
          metadataJson: JSON.stringify({ roleCode, propertyCount: targetPropertyIds.length }),
        },
      });

      return tx.user.findUnique({
        where: { id: user.id },
        include: {
          role: true,
          propertyAccesses: { select: { propertyId: true } },
        },
      });
    });

    return sendSuccess(res, { user: serializeUser(created) }, {}, 201);
  })
);

router.get(
  '/:userId',
  requirePermission(PERMISSIONS.USER_MANAGE),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const user = await prisma.user.findUnique({
      where: { id: req.params.userId },
      include: {
        role: true,
        propertyAccesses: { select: { propertyId: true } },
      },
    });
    if (!user) throw new AppError(404, 'NOT_FOUND', 'User not found.');
    return sendSuccess(res, { user: serializeUser(user) });
  })
);

router.patch(
  '/:userId',
  requirePermission(PERMISSIONS.USER_MANAGE),
  validate({ body: updateUserSchema }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const b = req.body;
    const existing = await prisma.user.findUnique({
      where: { id: req.params.userId },
      include: { role: true },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'User not found.');

    const data = {};
    if (b.name !== undefined) data.name = b.name;
    if (b.phone !== undefined) data.phone = b.phone;
    if (b.title !== undefined) data.title = b.title;
    if (b.specialty !== undefined) data.specialty = b.specialty;
    if (b.status !== undefined) data.status = normalizeUserStatus(b.status);

    let newRoleCode = existing.role.code;
    if (b.role !== undefined) {
      const parsedCode = normalizeRoleCode(b.role);
      if (!parsedCode) throw new AppError(400, 'INVALID_ROLE', 'Unsupported role.');
      const role = await prisma.role.findUnique({ where: { code: parsedCode } });
      if (!role) throw new AppError(400, 'INVALID_ROLE', 'Role not found.');
      data.roleId = role.id;
      newRoleCode = parsedCode;
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: req.params.userId },
        data,
      });

      if (b.assignedPropertyIds !== undefined || newRoleCode === ROLE_CODES.ADMIN) {
        let propertyIdsToAssign = b.assignedPropertyIds;
        if (newRoleCode === ROLE_CODES.ADMIN) {
          const allProps = await tx.property.findMany({
            where: { archivedAt: null },
            select: { id: true },
          });
          propertyIdsToAssign = allProps.map((p) => p.id);
        }

        if (Array.isArray(propertyIdsToAssign)) {
          const validProps = await tx.property.findMany({
            where: { id: { in: propertyIdsToAssign }, archivedAt: null },
            select: { id: true },
          });
          await tx.userPropertyAccess.deleteMany({
            where: { userId: req.params.userId },
          });
          for (const p of validProps) {
            await tx.userPropertyAccess.create({
              data: {
                userId: req.params.userId,
                propertyId: p.id,
                grantedByUserId: req.user.id,
              },
            });
          }
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          action: 'USER_UPDATED',
          entityType: 'User',
          entityId: req.params.userId,
          metadataJson: JSON.stringify({ roleCode: newRoleCode, status: data.status }),
        },
      });

      return tx.user.findUnique({
        where: { id: req.params.userId },
        include: {
          role: true,
          propertyAccesses: { select: { propertyId: true } },
        },
      });
    });

    return sendSuccess(res, { user: serializeUser(updated) });
  })
);

router.patch(
  '/:userId/status',
  requirePermission(PERMISSIONS.USER_MANAGE),
  validate({ body: z.object({ status: z.string().min(1) }) }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const updated = await prisma.user.update({
      where: { id: req.params.userId },
      data: { status: normalizeUserStatus(req.body.status) },
      include: {
        role: true,
        propertyAccesses: { select: { propertyId: true } },
      },
    });
    return sendSuccess(res, { user: serializeUser(updated) });
  })
);

router.get(
  '/:userId/properties',
  requirePermission(PERMISSIONS.ACCESS_ASSIGN),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const rows = await prisma.userPropertyAccess.findMany({
      where: { userId: req.params.userId },
      select: { propertyId: true },
    });
    return sendSuccess(res, {
      propertyIds: rows.map((r) => r.propertyId),
    });
  })
);

router.put(
  '/:userId/properties',
  requirePermission(PERMISSIONS.ACCESS_ASSIGN),
  validate({ body: z.object({ propertyIds: z.array(z.string()) }) }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const validProps = await prisma.property.findMany({
      where: { id: { in: req.body.propertyIds }, archivedAt: null },
      select: { id: true },
    });

    await prisma.$transaction(async (tx) => {
      await tx.userPropertyAccess.deleteMany({
        where: { userId: req.params.userId },
      });
      for (const p of validProps) {
        await tx.userPropertyAccess.create({
          data: {
            userId: req.params.userId,
            propertyId: p.id,
            grantedByUserId: req.user.id,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          action: 'USER_PROPERTIES_ASSIGNED',
          entityType: 'User',
          entityId: req.params.userId,
          metadataJson: JSON.stringify({ propertyIds: validProps.map((p) => p.id) }),
        },
      });
    });

    return sendSuccess(res, { propertyIds: validProps.map((p) => p.id) });
  })
);

module.exports = router;
