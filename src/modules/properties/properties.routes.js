const express = require('express');
const { z } = require('zod');
const { getPrismaClient } = require('../../config/prisma');
const { PERMISSIONS } = require('../../constants/permissions');
const { ROLE_CODES } = require('../../constants/roles');
const { authenticate } = require('../../middleware/authenticate');
const {
  requirePermission,
  requirePropertyAccess,
  getAccessiblePropertyWhere,
} = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { asyncHandler } = require('../../utils/asyncHandler');
const { sendSuccess } = require('../../utils/apiResponse');
const { AppError } = require('../../utils/AppError');
const {
  serializeProperty,
  serializeProject,
  serializePhoto,
} = require('../../utils/serializers');

const router = express.Router();
router.use(authenticate);

const createPropertySchema = z.object({
  name: z.string().trim().min(1).max(160),
  address: z.string().trim().min(1).max(200).optional(),
  addressLine1: z.string().trim().min(1).max(200).optional(),
  addressLine2: z.string().trim().max(200).optional().nullable(),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(50),
  zip: z.string().trim().min(1).max(20).optional(),
  postalCode: z.string().trim().min(1).max(20).optional(),
  country: z.string().trim().max(50).optional(),
  propertyType: z.string().trim().max(100).optional(),
  status: z.string().trim().max(50).optional(),
  bedrooms: z.coerce.number().int().min(0).max(50).optional(),
  bathrooms: z.coerce.number().min(0).max(50).optional(),
  yearBuilt: z.coerce.number().int().min(1700).max(2100).optional(),
  sqft: z.coerce.number().int().min(100).max(100000).optional(),
  originalSquareFeet: z.coerce.number().int().min(100).max(100000).optional(),
  renovatedSquareFeet: z.coerce.number().int().min(100).max(100000).optional().nullable(),
  lotSize: z.string().trim().max(60).optional(),
  acquisitionDate: z.string().optional().nullable(),
  renovationStartDate: z.string().optional().nullable(),
  targetCompletionDate: z.string().optional().nullable(),
  purchasePrice: z.coerce.number().min(0).optional(),
  asIsValue: z.coerce.number().min(0).optional().nullable(),
  allocatedRenovationBudget: z.coerce.number().min(0).optional(),
  rehabBudget: z.coerce.number().min(0).optional(),
  estimatedAfterRepairValue: z.coerce.number().min(0).optional(),
  afterRepairValue: z.coerce.number().min(0).optional(),
  holdingCostsMonthly: z.coerce.number().min(0).optional(),
  financingType: z.string().trim().max(120).optional(),
  finishedBasement: z.boolean().optional(),
  pool: z.boolean().optional(),
  cabana: z.boolean().optional(),
  adu: z.boolean().optional(),
  boatStorage: z.boolean().optional(),
  amenities: z.union([z.array(z.string()), z.string()]).optional(),
  notes: z.string().max(4000).optional().nullable(),
  coverPhoto: z.string().max(2000).optional().nullable(),
  coverPhotoUrl: z.string().max(2000).optional().nullable(),
});

const updatePropertySchema = createPropertySchema.partial();

function normalizeAmenities(amenities) {
  if (Array.isArray(amenities)) {
    return amenities.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof amenities === 'string') {
    return amenities
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
}

function parseDateOrNull(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

router.get(
  '/',
  requirePermission(PERMISSIONS.PROPERTY_READ),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const baseWhere = await getAccessiblePropertyWhere(req.user);
    const { search, status, propertyType } = req.query;

    const where = { ...baseWhere };
    if (status && status !== 'All') where.status = String(status);
    if (propertyType && propertyType !== 'All') where.propertyType = String(propertyType);
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { name: { contains: q } },
        { addressLine1: { contains: q } },
        { city: { contains: q } },
        { postalCode: { contains: q } },
      ];
    }

    const list = await prisma.property.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    return sendSuccess(res, {
      properties: list.map(serializeProperty),
    });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.PROPERTY_CREATE),
  validate({ body: createPropertySchema }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const b = req.body;
    const addressLine1 = b.addressLine1 || b.address;
    const postalCode = b.postalCode || b.zip || '00000';
    if (!addressLine1) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Street address is required.');
    }

    const amenitiesList = normalizeAmenities(b.amenities) || [];
    const origSqft = b.originalSquareFeet ?? b.sqft ?? 2200;
    const rehabBudget = b.rehabBudget ?? b.allocatedRenovationBudget ?? 0;
    const afterRepairValue = b.afterRepairValue ?? b.estimatedAfterRepairValue ?? 0;

    const created = await prisma.$transaction(async (tx) => {
      const prop = await tx.property.create({
        data: {
          name: b.name,
          addressLine1,
          addressLine2: b.addressLine2 || null,
          city: b.city,
          state: b.state,
          postalCode,
          country: b.country || 'US',
          propertyType: b.propertyType || 'Single Family Residence',
          status: b.status || 'Planning',
          bedrooms: b.bedrooms ?? 3,
          bathrooms: String(b.bathrooms ?? 2),
          yearBuilt: b.yearBuilt ?? 2000,
          originalSquareFeet: origSqft,
          renovatedSquareFeet: b.renovatedSquareFeet ?? null,
          lotSize: b.lotSize || null,
          renovationStartDate: parseDateOrNull(b.renovationStartDate || b.acquisitionDate),
          targetCompletionDate: parseDateOrNull(b.targetCompletionDate),
          purchasePrice: String(b.purchasePrice ?? 0),
          asIsValue: b.asIsValue !== undefined && b.asIsValue !== null ? String(b.asIsValue) : null,
          rehabBudget: String(rehabBudget),
          afterRepairValue: String(afterRepairValue),
          holdingCostsMonthly: String(b.holdingCostsMonthly ?? 0),
          financingType: b.financingType || null,
          finishedBasement: Boolean(b.finishedBasement),
          pool: Boolean(b.pool),
          cabana: Boolean(b.cabana),
          adu: Boolean(b.adu),
          boatStorage: Boolean(b.boatStorage),
          amenitiesJson: JSON.stringify(amenitiesList),
          notes: b.notes || null,
          coverPhotoUrl:
            b.coverPhotoUrl ||
            b.coverPhoto ||
            'https://images.unsplash.com/photo-1600047509807-ba8f99d2cdde?auto=format&fit=crop&w=1000&q=80',
        },
      });

      // Grant access to all Admin users automatically
      const admins = await tx.user.findMany({
        where: { role: { code: ROLE_CODES.ADMIN } },
        select: { id: true },
      });
      for (const admin of admins) {
        await tx.userPropertyAccess.upsert({
          where: { userId_propertyId: { userId: admin.id, propertyId: prop.id } },
          update: {},
          create: {
            userId: admin.id,
            propertyId: prop.id,
            grantedByUserId: req.user.id,
          },
        });
      }

      return prop;
    });

    return sendSuccess(res, { property: serializeProperty(created) }, {}, 201);
  })
);

router.get(
  '/:propertyId',
  requirePermission(PERMISSIONS.PROPERTY_READ),
  requirePropertyAccess((req) => req.params.propertyId),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const prop = await prisma.property.findUnique({
      where: { id: req.params.propertyId },
    });
    if (!prop || prop.archivedAt) {
      throw new AppError(404, 'NOT_FOUND', 'Property not found.');
    }
    return sendSuccess(res, { property: serializeProperty(prop) });
  })
);

router.patch(
  '/:propertyId',
  requirePermission(PERMISSIONS.PROPERTY_UPDATE),
  requirePropertyAccess((req) => req.params.propertyId),
  validate({ body: updatePropertySchema }),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const b = req.body;
    const data = {};

    if (b.name !== undefined) data.name = b.name;
    if (b.addressLine1 !== undefined || b.address !== undefined) {
      data.addressLine1 = b.addressLine1 || b.address;
    }
    if (b.city !== undefined) data.city = b.city;
    if (b.state !== undefined) data.state = b.state;
    if (b.postalCode !== undefined || b.zip !== undefined) {
      data.postalCode = b.postalCode || b.zip;
    }
    if (b.propertyType !== undefined) data.propertyType = b.propertyType;
    if (b.status !== undefined) data.status = b.status;
    if (b.bedrooms !== undefined) data.bedrooms = b.bedrooms;
    if (b.bathrooms !== undefined) data.bathrooms = String(b.bathrooms);
    if (b.yearBuilt !== undefined) data.yearBuilt = b.yearBuilt;
    if (b.originalSquareFeet !== undefined || b.sqft !== undefined) {
      data.originalSquareFeet = b.originalSquareFeet ?? b.sqft;
    }
    if (b.renovatedSquareFeet !== undefined) data.renovatedSquareFeet = b.renovatedSquareFeet;
    if (b.lotSize !== undefined) data.lotSize = b.lotSize;
    if (b.renovationStartDate !== undefined || b.acquisitionDate !== undefined) {
      data.renovationStartDate = parseDateOrNull(b.renovationStartDate || b.acquisitionDate);
    }
    if (b.targetCompletionDate !== undefined) {
      data.targetCompletionDate = parseDateOrNull(b.targetCompletionDate);
    }
    if (b.purchasePrice !== undefined) data.purchasePrice = String(b.purchasePrice);
    if (b.asIsValue !== undefined) {
      data.asIsValue = b.asIsValue !== null ? String(b.asIsValue) : null;
    }
    if (b.rehabBudget !== undefined || b.allocatedRenovationBudget !== undefined) {
      data.rehabBudget = String(b.rehabBudget ?? b.allocatedRenovationBudget);
    }
    if (b.afterRepairValue !== undefined || b.estimatedAfterRepairValue !== undefined) {
      data.afterRepairValue = String(b.afterRepairValue ?? b.estimatedAfterRepairValue);
    }
    if (b.holdingCostsMonthly !== undefined) data.holdingCostsMonthly = String(b.holdingCostsMonthly);
    if (b.financingType !== undefined) data.financingType = b.financingType;
    if (b.finishedBasement !== undefined) data.finishedBasement = b.finishedBasement;
    if (b.pool !== undefined) data.pool = b.pool;
    if (b.cabana !== undefined) data.cabana = b.cabana;
    if (b.adu !== undefined) data.adu = b.adu;
    if (b.boatStorage !== undefined) data.boatStorage = b.boatStorage;
    if (b.amenities !== undefined) {
      data.amenitiesJson = JSON.stringify(normalizeAmenities(b.amenities) || []);
    }
    if (b.notes !== undefined) data.notes = b.notes;
    if (b.coverPhotoUrl !== undefined || b.coverPhoto !== undefined) {
      data.coverPhotoUrl = b.coverPhotoUrl || b.coverPhoto;
    }

    const updated = await prisma.property.update({
      where: { id: req.params.propertyId },
      data,
    });

    return sendSuccess(res, { property: serializeProperty(updated) });
  })
);

router.post(
  '/:propertyId/archive',
  requirePermission(PERMISSIONS.PROPERTY_ARCHIVE),
  requirePropertyAccess((req) => req.params.propertyId),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const updated = await prisma.property.update({
      where: { id: req.params.propertyId },
      data: { archivedAt: new Date() },
    });
    return sendSuccess(res, { property: serializeProperty(updated) });
  })
);

router.get(
  '/:propertyId/projects',
  requirePermission(PERMISSIONS.PROJECT_READ),
  requirePropertyAccess((req) => req.params.propertyId),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const list = await prisma.project.findMany({
      where: { propertyId: req.params.propertyId, archivedAt: null },
      include: {
        projectManager: { select: { id: true, name: true, phone: true, email: true } },
        milestones: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, { projects: list.map(serializeProject) });
  })
);

router.get(
  '/:propertyId/photos',
  requirePermission(PERMISSIONS.PHOTO_READ),
  requirePropertyAccess((req) => req.params.propertyId),
  asyncHandler(async (req, res) => {
    const prisma = getPrismaClient();
    const list = await prisma.photo.findMany({
      where: { propertyId: req.params.propertyId },
      include: { uploadedBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, { photos: list.map((p) => serializePhoto(p)) });
  })
);

module.exports = router;
