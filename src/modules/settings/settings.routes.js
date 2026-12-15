const express = require('express');
const { z } = require('zod');
const { getPrismaClient } = require('../../config/prisma');
const { PERMISSIONS } = require('../../constants/permissions');
const { authenticate } = require('../../middleware/authenticate');
const { requirePermission } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { asyncHandler } = require('../../utils/asyncHandler');
const { sendSuccess } = require('../../utils/apiResponse');

const router = express.Router();
router.use(authenticate);

const updateSettingsSchema = z.object({
  companyName: z.string().trim().min(1).max(160).optional(),
  licenseNumber: z.string().trim().max(80).optional(),
  primaryEmail: z.string().trim().email().optional(),
  primaryPhone: z.string().trim().max(40).optional(),
  headquarters: z.string().trim().max(250).optional(),
  currency: z.string().trim().max(30).optional(),
  fiscalYearStart: z.string().trim().max(30).optional(),
  varianceAlertThresholdPercent: z.coerce.number().int().min(1).max(50).optional(),
  requirePhotoOnMilestone: z.boolean().optional(),
  notifyOnOverBudgetLineItem: z.boolean().optional(),
  notifyStakeholdersWeeklyDigest: z.boolean().optional(),
  autoRestrictUnassignedProperties: z.boolean().optional(),
});

router.get(
  '/',
  requirePermission(PERMISSIONS.DASHBOARD_READ),
  asyncHandler(async (_req, res) => {
    const prisma = getPrismaClient();
    const settings = await prisma.workspaceSetting.findUnique({
      where: { id: 'default' },
    });
    return sendSuccess(res, { settings });
  })
);

router.patch(
  '/',
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  validate({ body: updateSettingsSchema }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const updated = await prisma.workspaceSetting.upsert({
      where: { id: 'default' },
      update: req.body,
      create: {
        id: 'default',
        companyName: req.body.companyName || 'Crestline Residential Partners LLC',
        licenseNumber: req.body.licenseNumber || 'TX-GC-884920',
        primaryEmail: req.body.primaryEmail || 'operations@crestlinebuild.com',
        primaryPhone: req.body.primaryPhone || '(512) 555-0100',
        headquarters: req.body.headquarters || 'Austin, TX',
        ...req.body,
      },
    });
    return sendSuccess(res, { settings: updated });
  })
);

module.exports = router;
