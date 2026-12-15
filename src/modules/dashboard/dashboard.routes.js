const express = require('express');
const { getPrismaClient } = require('../../config/prisma');
const { PERMISSIONS } = require('../../constants/permissions');
const { authenticate } = require('../../middleware/authenticate');
const { requirePermission, getAccessiblePropertyWhere } = require('../../middleware/authorize');
const { asyncHandler } = require('../../utils/asyncHandler');
const { sendSuccess } = require('../../utils/apiResponse');
const { summarizeRepairItems, toIsoDate } = require('../../utils/serializers');
const { toCents, centsToDecimalString } = require('../../utils/decimal');

const router = express.Router();
router.use(authenticate);

router.get(
  '/summary',
  requirePermission(PERMISSIONS.DASHBOARD_READ),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const propertyWhere = await getAccessiblePropertyWhere(req.user);

    const properties = await prisma.property.findMany({
      where: propertyWhere,
      include: {
        projects: {
          where: { archivedAt: null },
          include: { repairItems: true },
        },
      },
    });

    let totalAcquisitionCents = 0;
    let totalArvCents = 0;
    const allItems = [];
    let projectCount = 0;
    let activeProjectCount = 0;
    let completedProjectCount = 0;

    for (const prop of properties) {
      totalAcquisitionCents += toCents(prop.purchasePrice) ?? 0;
      totalArvCents += toCents(prop.afterRepairValue) ?? 0;
      for (const prj of prop.projects) {
        projectCount += 1;
        if (prj.status === 'Completed') completedProjectCount += 1;
        else if (prj.status !== 'Cancelled') activeProjectCount += 1;
        allItems.push(...prj.repairItems);
      }
    }

    const budgetSummary = summarizeRepairItems(allItems);

    return sendSuccess(res, {
      propertyCount: properties.length,
      activePropertyCount: properties.filter((p) => p.status !== 'Completed').length,
      completedPropertyCount: properties.filter((p) => p.status === 'Completed').length,
      projectCount,
      activeProjectCount,
      completedProjectCount,
      totalAcquisitionBasis: centsToDecimalString(totalAcquisitionCents),
      totalProjectedARV: centsToDecimalString(totalArvCents),
      ...budgetSummary,
    });
  })
);

router.get(
  '/budget-variance',
  requirePermission(PERMISSIONS.DASHBOARD_READ, PERMISSIONS.BUDGET_READ),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const propertyWhere = await getAccessiblePropertyWhere(req.user);
    const properties = await prisma.property.findMany({
      where: propertyWhere,
      include: {
        projects: {
          where: { archivedAt: null },
          include: { repairItems: true },
        },
      },
    });

    const perProperty = properties.map((prop) => {
      const items = prop.projects.flatMap((p) => p.repairItems);
      return {
        propertyId: prop.id,
        propertyName: prop.name,
        ...summarizeRepairItems(items),
      };
    });

    return sendSuccess(res, { properties: perProperty });
  })
);

router.get(
  '/upcoming-completions',
  requirePermission(PERMISSIONS.DASHBOARD_READ),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const propertyWhere = await getAccessiblePropertyWhere(req.user);
    const projects = await prisma.project.findMany({
      where: {
        archivedAt: null,
        status: { notIn: ['Completed', 'Cancelled'] },
        property: propertyWhere,
      },
      include: { property: { select: { id: true, name: true } } },
      orderBy: { targetCompletionDate: 'asc' },
      take: 10,
    });

    return sendSuccess(res, {
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        propertyId: p.propertyId,
        propertyName: p.property.name,
        status: p.status,
        completionPercent: p.completionPercent,
        targetCompletionDate: toIsoDate(p.targetCompletionDate),
      })),
    });
  })
);

router.get(
  '/recent-activity',
  requirePermission(PERMISSIONS.DASHBOARD_READ),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const propertyWhere = await getAccessiblePropertyWhere(req.user);
    const [recentPhotos, recentMessages] = await Promise.all([
      prisma.photo.findMany({
        where: { property: propertyWhere },
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: { id: true, propertyId: true, title: true, stage: true, createdAt: true },
      }),
      prisma.message.findMany({
        where: { deletedAt: null, property: propertyWhere },
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: {
          id: true,
          propertyId: true,
          threadId: true,
          body: true,
          createdAt: true,
          sender: { select: { id: true, name: true } },
        },
      }),
    ]);

    return sendSuccess(res, { recentPhotos, recentMessages });
  })
);

module.exports = router;
