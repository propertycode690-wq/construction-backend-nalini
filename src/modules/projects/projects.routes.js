const express = require('express');
const { z } = require('zod');
const { getPrismaClient } = require('../../config/prisma');
const { PERMISSIONS } = require('../../constants/permissions');
const { authenticate } = require('../../middleware/authenticate');
const {
  requirePermission,
  requirePropertyAccess,
  assertUserHasPropertyAccess,
  getAccessiblePropertyWhere,
} = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { asyncHandler } = require('../../utils/asyncHandler');
const { sendSuccess } = require('../../utils/apiResponse');
const { AppError } = require('../../utils/AppError');
const {
  serializeProject,
  serializeRepairItem,
  summarizeRepairItems,
} = require('../../utils/serializers');

const router = express.Router();
router.use(authenticate);

const milestoneInputSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1).max(200),
  status: z.enum(['Pending', 'In Progress', 'Completed']).default('Pending'),
  dueDate: z.string().optional().nullable(),
});

const createProjectSchema = z.object({
  propertyId: z.string().min(1),
  name: z.string().trim().min(1).max(200),
  type: z.string().trim().max(100).optional(),
  projectType: z.string().trim().max(100).optional(),
  status: z.string().trim().max(50).optional(),
  priority: z.string().trim().max(30).optional(),
  managerId: z.string().optional().nullable(),
  projectManagerUserId: z.string().optional().nullable(),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  targetCompletionDate: z.string().optional().nullable(),
  completionPercent: z.coerce.number().int().min(0).max(100).optional(),
  permitNumber: z.string().trim().max(80).optional().nullable(),
  contractor: z.string().trim().max(160).optional().nullable(),
  description: z.string().max(4000).optional().nullable(),
  milestones: z.array(milestoneInputSchema).optional(),
});

const updateProjectSchema = createProjectSchema.omit({ propertyId: true }).partial();

function parseDateOrNull(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function resolveProjectPropertyId(req, prisma) {
  const proj = await prisma.project.findUnique({
    where: { id: req.params.projectId },
    select: { propertyId: true, archivedAt: true },
  });
  if (!proj || proj.archivedAt) return null;
  return proj.propertyId;
}

router.get(
  '/',
  requirePermission(PERMISSIONS.PROJECT_READ),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const propertyWhere = await getAccessiblePropertyWhere(req.user);
    const { propertyId, status, search } = req.query;

    const where = {
      archivedAt: null,
      property: propertyWhere,
    };

    if (propertyId && propertyId !== 'All') {
      await assertUserHasPropertyAccess(req.user, String(propertyId));
      where.propertyId = String(propertyId);
    }
    if (status && status !== 'All') {
      where.status = String(status);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [{ name: { contains: q } }, { projectType: { contains: q } }];
    }

    const list = await prisma.project.findMany({
      where,
      include: {
        projectManager: { select: { id: true, name: true, phone: true, email: true } },
        milestones: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return sendSuccess(res, { projects: list.map(serializeProject) });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.PROJECT_CREATE),
  validate({ body: createProjectSchema }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const b = req.body;

    // Verify property exists and user has access to it
    const prop = await prisma.property.findUnique({ where: { id: b.propertyId } });
    if (!prop || prop.archivedAt) {
      throw new AppError(404, 'NOT_FOUND', 'Parent property not found.');
    }
    await assertUserHasPropertyAccess(req.user, prop.id);

    const managerUserId = b.projectManagerUserId ?? b.managerId ?? null;
    let managerRecord = null;
    if (managerUserId) {
      managerRecord = await prisma.user.findUnique({
        where: { id: managerUserId },
        select: { id: true, name: true, phone: true, email: true },
      });
    }

    const defaultMilestones = b.milestones || [
      {
        title: 'Scope Kickoff & Site Mobilization',
        status: 'In Progress',
        dueDate: b.startDate || '2026-08-01',
      },
      {
        title: 'Substantial Completion & Inspection',
        status: 'Pending',
        dueDate: b.endDate || b.targetCompletionDate || '2026-12-01',
      },
    ];

    const created = await prisma.$transaction(async (tx) => {
      if (managerRecord?.id) {
        await tx.userPropertyAccess.upsert({
          where: {
            userId_propertyId: {
              userId: managerRecord.id,
              propertyId: prop.id,
            },
          },
          update: {},
          create: {
            userId: managerRecord.id,
            propertyId: prop.id,
            grantedByUserId: req.user.id,
          },
        });
      }

      return tx.project.create({
        data: {
          propertyId: prop.id,
          name: b.name,
          projectType: b.projectType || b.type || 'Interior Renovation',
          status: b.status || 'Planning',
          priority: b.priority || 'Medium',
          projectManagerUserId: managerRecord?.id || null,
          managerName: managerRecord?.name || null,
          managerPhone: managerRecord?.phone || null,
          managerEmail: managerRecord?.email || null,
          startDate: parseDateOrNull(b.startDate),
          targetCompletionDate: parseDateOrNull(b.targetCompletionDate || b.endDate),
          completionPercent: b.completionPercent ?? 0,
          permitNumber: b.permitNumber || null,
          contractor: b.contractor || null,
          description: b.description || null,
          milestones: {
            create: defaultMilestones.map((m, idx) => ({
              title: m.title,
              status: m.status || 'Pending',
              dueDate: parseDateOrNull(m.dueDate),
              sortOrder: idx + 1,
            })),
          },
        },
        include: {
          projectManager: { select: { id: true, name: true, phone: true, email: true } },
          milestones: true,
        },
      });
    });

    return sendSuccess(res, { project: serializeProject(created) }, {}, 201);
  })
);

router.get(
  '/:projectId',
  requirePermission(PERMISSIONS.PROJECT_READ),
  requirePropertyAccess(resolveProjectPropertyId),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const project = await prisma.project.findUnique({
      where: { id: req.params.projectId },
      include: {
        projectManager: { select: { id: true, name: true, phone: true, email: true } },
        milestones: true,
      },
    });
    if (!project || project.archivedAt) {
      throw new AppError(404, 'NOT_FOUND', 'Project not found.');
    }
    return sendSuccess(res, { project: serializeProject(project) });
  })
);

router.patch(
  '/:projectId',
  requirePermission(PERMISSIONS.PROJECT_UPDATE),
  requirePropertyAccess(resolveProjectPropertyId),
  validate({ body: updateProjectSchema }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const b = req.body;
    const data = {};

    if (b.name !== undefined) data.name = b.name;
    if (b.projectType !== undefined || b.type !== undefined) {
      data.projectType = b.projectType || b.type;
    }
    if (b.status !== undefined) data.status = b.status;
    if (b.priority !== undefined) data.priority = b.priority;
    if (b.startDate !== undefined) data.startDate = parseDateOrNull(b.startDate);
    if (b.targetCompletionDate !== undefined || b.endDate !== undefined) {
      data.targetCompletionDate = parseDateOrNull(b.targetCompletionDate || b.endDate);
    }
    if (b.completionPercent !== undefined) data.completionPercent = b.completionPercent;
    if (b.permitNumber !== undefined) data.permitNumber = b.permitNumber;
    if (b.contractor !== undefined) data.contractor = b.contractor;
    if (b.description !== undefined) data.description = b.description;

    const managerUserId = b.projectManagerUserId ?? b.managerId;
    if (managerUserId !== undefined) {
      if (managerUserId) {
        const mgr = await prisma.user.findUnique({
          where: { id: managerUserId },
          select: { id: true, name: true, phone: true, email: true },
        });
        if (!mgr) {
          throw new AppError(404, 'NOT_FOUND', 'Selected project manager does not exist.');
        }
        data.projectManagerUserId = mgr.id;
        data.managerName = mgr.name;
        data.managerPhone = mgr.phone;
        data.managerEmail = mgr.email;
      } else {
        data.projectManagerUserId = null;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (data.projectManagerUserId) {
        await tx.userPropertyAccess.upsert({
          where: {
            userId_propertyId: {
              userId: data.projectManagerUserId,
              propertyId: req.resolvedPropertyId,
            },
          },
          update: {},
          create: {
            userId: data.projectManagerUserId,
            propertyId: req.resolvedPropertyId,
            grantedByUserId: req.user.id,
          },
        });
      }

      if (Array.isArray(b.milestones)) {
        for (const ms of b.milestones) {
          if (ms.id) {
            await tx.projectMilestone.updateMany({
              where: { id: ms.id, projectId: req.params.projectId },
              data: {
                title: ms.title,
                status: ms.status,
                dueDate: parseDateOrNull(ms.dueDate),
              },
            });
          }
        }
      }

      return tx.project.update({
        where: { id: req.params.projectId },
        data,
        include: {
          projectManager: { select: { id: true, name: true, phone: true, email: true } },
          milestones: true,
        },
      });
    });

    return sendSuccess(res, { project: serializeProject(updated) });
  })
);

router.post(
  '/:projectId/assign-manager',
  requirePermission(PERMISSIONS.PROJECT_UPDATE, PERMISSIONS.ACCESS_ASSIGN),
  requirePropertyAccess(resolveProjectPropertyId),
  validate({
    body: z.object({
      managerId: z.string().min(1),
    }),
  }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const { managerId } = req.body;

    const mgr = await prisma.user.findUnique({
      where: { id: managerId },
      select: { id: true, name: true, phone: true, email: true, status: true },
    });
    if (!mgr) {
      throw new AppError(404, 'NOT_FOUND', 'Manager user not found.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.userPropertyAccess.upsert({
        where: {
          userId_propertyId: {
            userId: mgr.id,
            propertyId: req.resolvedPropertyId,
          },
        },
        update: {},
        create: {
          userId: mgr.id,
          propertyId: req.resolvedPropertyId,
          grantedByUserId: req.user.id,
        },
      });

      const proj = await tx.project.update({
        where: { id: req.params.projectId },
        data: {
          projectManagerUserId: mgr.id,
          managerName: mgr.name,
          managerPhone: mgr.phone,
          managerEmail: mgr.email,
        },
        include: {
          projectManager: { select: { id: true, name: true, phone: true, email: true } },
          milestones: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          action: 'PROJECT_MANAGER_ASSIGNED',
          entityType: 'Project',
          entityId: proj.id,
          metadataJson: JSON.stringify({ managerId: mgr.id, propertyId: proj.propertyId }),
        },
      });

      return proj;
    });

    return sendSuccess(res, { project: serializeProject(updated) });
  })
);

router.get(
  '/:projectId/repair-items',
  requirePermission(PERMISSIONS.BUDGET_READ),
  requirePropertyAccess(resolveProjectPropertyId),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const items = await prisma.repairItem.findMany({
      where: { projectId: req.params.projectId },
      include: { project: { select: { propertyId: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return sendSuccess(res, {
      repairItems: items.map(serializeRepairItem),
      summary: summarizeRepairItems(items),
    });
  })
);

router.get(
  '/:projectId/budget',
  requirePermission(PERMISSIONS.BUDGET_READ),
  requirePropertyAccess(resolveProjectPropertyId),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const items = await prisma.repairItem.findMany({
      where: { projectId: req.params.projectId },
      include: { project: { select: { propertyId: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return sendSuccess(res, {
      summary: summarizeRepairItems(items),
      items: items.map(serializeRepairItem),
    });
  })
);

module.exports = router;
