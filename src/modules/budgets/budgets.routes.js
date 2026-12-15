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
  serializeRepairItem,
  summarizeRepairItems,
} = require('../../utils/serializers');

const router = express.Router();
router.use(authenticate);

const repairItemCreateSchema = z.object({
  category: z.string().trim().min(1).max(100).default('General'),
  name: z.string().trim().min(1).max(200).optional(),
  item: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(2000).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  vendor: z.string().trim().max(150).optional().nullable(),
  estimatedCost: z.coerce.number().min(0),
  // Null finalCost allowed; empty string becomes null (never coerced to 0)
  finalCost: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.coerce.number().min(0).nullable()
  ),
  status: z.string().trim().max(50).optional(),
  completedAt: z.string().optional().nullable(),
});

const repairItemUpdateSchema = z.object({
  category: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1).max(200).optional(),
  item: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(2000).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  vendor: z.string().trim().max(150).optional().nullable(),
  estimatedCost: z.coerce.number().min(0).optional(),
  finalCost: z.preprocess(
    (v) => (v === '' ? null : v),
    z.coerce.number().min(0).nullable().optional()
  ),
  status: z.string().trim().max(50).optional(),
  completedAt: z.string().optional().nullable(),
});

async function resolveProjectProperty(req, prisma) {
  const proj = await prisma.project.findUnique({
    where: { id: req.params.projectId },
    select: { propertyId: true, archivedAt: true },
  });
  return !proj || proj.archivedAt ? null : proj.propertyId;
}

async function resolveRepairItemProperty(req, prisma) {
  const item = await prisma.repairItem.findUnique({
    where: { id: req.params.repairItemId },
    include: { project: { select: { propertyId: true } } },
  });
  return item?.project?.propertyId || null;
}

function parseDateOrNull(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Unified scoped budget line items for the `/budget` & `/financials` screens
router.get(
  '/repair-items',
  requirePermission(PERMISSIONS.BUDGET_READ),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const propertyWhere = await getAccessiblePropertyWhere(req.user);
    const { propertyId, projectId, status, search } = req.query;

    const where = {
      project: {
        archivedAt: null,
        property: propertyWhere,
      },
    };

    if (propertyId && propertyId !== 'All') {
      await assertUserHasPropertyAccess(req.user, String(propertyId));
      where.project.propertyId = String(propertyId);
    }
    if (projectId && projectId !== 'All') {
      where.projectId = String(projectId);
    }
    if (status && status !== 'All') {
      where.status = String(status);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { name: { contains: q } },
        { category: { contains: q } },
        { vendor: { contains: q } },
      ];
    }

    const items = await prisma.repairItem.findMany({
      where,
      include: { project: { select: { propertyId: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return sendSuccess(res, {
      repairItems: items.map(serializeRepairItem),
      summary: summarizeRepairItems(items),
    });
  })
);

router.post(
  '/projects/:projectId/repair-items',
  requirePermission(PERMISSIONS.REPAIR_ITEM_CREATE),
  requirePropertyAccess(resolveProjectProperty),
  validate({ body: repairItemCreateSchema }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const b = req.body;
    const itemName = b.name || b.item;
    if (!itemName) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Repair item name is required.');
    }

    const created = await prisma.$transaction(async (tx) => {
      const createdItem = await tx.repairItem.create({
        data: {
          projectId: req.params.projectId,
          category: b.category || 'General',
          name: itemName,
          description: b.description ?? b.notes ?? null,
          vendor: b.vendor || null,
          estimatedCost: String(b.estimatedCost),
          finalCost: b.finalCost !== null && b.finalCost !== undefined ? String(b.finalCost) : null,
          status: b.status || 'Estimated',
          completedAt: parseDateOrNull(b.completedAt),
          createdByUserId: req.user.id,
        },
        include: { project: { select: { propertyId: true } } },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          action: 'REPAIR_ITEM_CREATED',
          entityType: 'RepairItem',
          entityId: createdItem.id,
          metadataJson: JSON.stringify({
            projectId: createdItem.projectId,
            estimatedCost: createdItem.estimatedCost,
            finalCost: createdItem.finalCost,
          }),
        },
      });

      return createdItem;
    });

    return sendSuccess(
      res,
      { repairItem: serializeRepairItem(created) },
      {},
      201
    );
  })
);

router.get(
  '/repair-items/:repairItemId',
  requirePermission(PERMISSIONS.BUDGET_READ),
  requirePropertyAccess(resolveRepairItemProperty),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const item = await prisma.repairItem.findUnique({
      where: { id: req.params.repairItemId },
      include: { project: { select: { propertyId: true } } },
    });
    if (!item) throw new AppError(404, 'NOT_FOUND', 'Repair item not found.');
    return sendSuccess(res, { repairItem: serializeRepairItem(item) });
  })
);

router.patch(
  '/repair-items/:repairItemId',
  requirePermission(PERMISSIONS.REPAIR_ITEM_UPDATE),
  requirePropertyAccess(resolveRepairItemProperty),
  validate({ body: repairItemUpdateSchema }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const b = req.body;
    const data = {};

    if (b.category !== undefined) data.category = b.category;
    if (b.name !== undefined || b.item !== undefined) data.name = b.name || b.item;
    if (b.description !== undefined || b.notes !== undefined) {
      data.description = b.description ?? b.notes;
    }
    if (b.vendor !== undefined) data.vendor = b.vendor;
    if (b.estimatedCost !== undefined) data.estimatedCost = String(b.estimatedCost);
    if (b.finalCost !== undefined) {
      data.finalCost = b.finalCost !== null ? String(b.finalCost) : null;
    }
    if (b.status !== undefined) data.status = b.status;
    if (b.completedAt !== undefined) data.completedAt = parseDateOrNull(b.completedAt);

    if (b.status === 'Paid') {
      const current = await prisma.repairItem.findUnique({
        where: { id: req.params.repairItemId },
        select: { finalCost: true },
      });
      const resultingFinal =
        data.finalCost !== undefined ? data.finalCost : current?.finalCost;
      if (resultingFinal === null || resultingFinal === undefined) {
        throw new AppError(
          400,
          'FINAL_COST_REQUIRED',
          'A final cost must be provided before marking a repair item Paid.'
        );
      }
    }

    const updated = await prisma.repairItem.update({
      where: { id: req.params.repairItemId },
      data,
      include: { project: { select: { propertyId: true } } },
    });

    return sendSuccess(res, { repairItem: serializeRepairItem(updated) });
  })
);

router.patch(
  '/repair-items/:repairItemId/final-cost',
  requirePermission(PERMISSIONS.REPAIR_ITEM_UPDATE),
  requirePropertyAccess(resolveRepairItemProperty),
  validate({
    body: z.object({
      finalCost: z.preprocess(
        (v) => (v === '' || v === undefined ? null : v),
        z.coerce.number().min(0).nullable()
      ),
    }),
  }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const updated = await prisma.repairItem.update({
      where: { id: req.params.repairItemId },
      data: {
        finalCost: req.body.finalCost !== null ? String(req.body.finalCost) : null,
      },
      include: { project: { select: { propertyId: true } } },
    });
    return sendSuccess(res, { repairItem: serializeRepairItem(updated) });
  })
);

router.post(
  '/repair-items/:repairItemId/complete',
  requirePermission(PERMISSIONS.REPAIR_ITEM_UPDATE),
  requirePropertyAccess(resolveRepairItemProperty),
  validate({
    body: z.object({
      finalCost: z.coerce.number().min(0).optional(),
      completedAt: z.string().optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const existing = await prisma.repairItem.findUnique({
      where: { id: req.params.repairItemId },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Repair item not found.');

    const resolvedFinal =
      req.body.finalCost !== undefined
        ? String(req.body.finalCost)
        : existing.finalCost;

    if (resolvedFinal === null || resolvedFinal === undefined) {
      throw new AppError(
        400,
        'FINAL_COST_REQUIRED',
        'A final cost must be provided before marking a repair item complete.'
      );
    }

    const updated = await prisma.repairItem.update({
      where: { id: req.params.repairItemId },
      data: {
        finalCost: String(resolvedFinal),
        status: 'Paid',
        completedAt: req.body.completedAt ? new Date(req.body.completedAt) : new Date(),
      },
      include: { project: { select: { propertyId: true } } },
    });

    return sendSuccess(res, { repairItem: serializeRepairItem(updated) });
  })
);

router.delete(
  '/repair-items/:repairItemId',
  requirePermission(PERMISSIONS.BUDGET_UPDATE),
  requirePropertyAccess(resolveRepairItemProperty),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    await prisma.repairItem.delete({
      where: { id: req.params.repairItemId },
    });
    return sendSuccess(res, { deleted: true, id: req.params.repairItemId });
  })
);

module.exports = router;
